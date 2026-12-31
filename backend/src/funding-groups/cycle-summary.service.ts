import {
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { z } from 'zod';
import { potTotal } from '../actions-proposals/mir-withdrawal.contract';
import type { GovernanceTally } from '../common/governance-tally.types';
import type {
  AvailableFigure,
  Comparison,
  CycleFigure,
  CycleSeries,
  CycleSummary,
  CycleSummaryBase,
  Returns,
  VendorContractFigures,
  VendorContractReader,
} from './cycle-summary.contract';
import { VENDOR_CONTRACT_READER } from './cycle-summary.contract';
import {
  chainSnapshot,
  evidenceFor,
  failed,
  measured,
  notImported,
  notPublished,
  primeProposal,
  transactionSnapshot,
} from './cycle-summary-evidence';
import type { FundingCycle, FundingGroup } from './funding-groups.schema';
import { FundingGroupsService } from './funding-groups.service';
import { LOVELACE } from '../treasury-contracts/contract-figures';
import { cyclePollThreshold } from '../governance/thresholds';

export const MANDATE_TALLY_READER = Symbol('MANDATE_TALLY_READER');
export type MandateTallyReader = (
  id: string,
) => Promise<GovernanceTally | undefined>;
type Evidence = NonNullable<ReturnType<typeof evidenceFor>>;

const adaToLovelace = (value: number) => {
  const lovelace = Math.round(value * 1_000_000);
  return Number.isSafeInteger(lovelace) && lovelace >= 0
    ? BigInt(lovelace)
    : null;
};

const reportsAnything = (group: FundingGroup, cycle: FundingCycle) =>
  [...group.reportedFigures, ...cycle.reportedFigures].some(
    (figure) => figure.mark === 'reported',
  );

export const reasonOf = (error: unknown) =>
  error instanceof Error ? error.message : 'unknown error';

/** True when any figure in the response is a failed read, so it must not be cached. */
export const hasFailedFigure = (value: unknown): boolean =>
  Array.isArray(value)
    ? value.some(hasFailedFigure)
    : typeof value === 'object' &&
      value !== null &&
      ((value as { state?: unknown }).state === 'failed' ||
        Object.values(value).some(hasFailedFigure));

const fromReport = (
  row: FundingCycle['reportedFigures'][number],
): AvailableFigure<number | string> => ({
  state: 'reported',
  source: { name: row.sourceName, url: row.url, readAt: row.readAt },
  value: row.value,
});

function compare(
  cycle: FundingCycle,
  metric: string,
  primary: Comparison['primary'],
  groupReports: boolean,
): Comparison {
  const reports = cycle.reportedFigures
    .filter((row) => row.mark === 'reported' && row.metric === metric)
    .map((row) => {
      let difference: string | number | null = null;
      if ('value' in primary && typeof row.value === 'number') {
        if (typeof primary.value === 'number')
          difference = Math.abs(primary.value - row.value);
        else {
          const report = adaToLovelace(row.value);
          if (report !== null) {
            const delta = BigInt(primary.value) - report;
            difference = (delta < 0n ? -delta : delta).toString();
          }
        }
      }
      return { figure: fromReport(row), difference };
    });
  const absent = groupReports
    ? 'no figure from the group'
    : 'group does not report';
  return {
    metric,
    primary,
    reports,
    reportState: reports.length ? 'reported' : absent,
  };
}

function countFrom(
  cycle: FundingCycle,
  evidence: { count: number; source: string },
): AvailableFigure<number> | undefined {
  if (evidence.source === 'koios') return measured(evidence.count);
  const source = cycle.sources.find((row) => row.key === evidence.source);
  return source
    ? {
        state: 'reported',
        source: {
          name: source.label,
          url: source.url,
          readAt: chainSnapshot.readAt,
        },
        value: evidence.count,
      }
    : undefined;
}

function staticSeries(
  cycle: FundingCycle,
  evidence: Evidence,
): Partial<CycleSeries> {
  const series: Partial<CycleSeries> = {};
  const counts = new Map(evidence.steps?.map((step) => [step.key, step]));
  const steps = cycle.steps.flatMap(({ key }) => {
    const evidence = counts.get(key);
    const count = evidence && countFrom(cycle, evidence);
    return count ? [{ key, count }] : [];
  });
  if (steps.length) series.steps = steps;
  if (evidence.treasury) {
    const { readAt = transactionSnapshot.readAt, ...returns } =
      evidence.treasury;
    series.returnedToTreasury = measured(returns, {
      ...transactionSnapshot,
      readAt,
    });
  }
  if (evidence.monthly?.length)
    series.withdrawalsByMonth = measured(evidence.monthly, transactionSnapshot);
  if (evidence.plannedSplit?.length)
    series.plannedSplit = {
      state: 'reported',
      source: primeProposal,
      value: evidence.plannedSplit,
    };
  return series;
}

const stepDeadline = z.iso.datetime();

function openSummary(
  base: CycleSummaryBase,
  cycle: FundingCycle,
): CycleSummary {
  const report = (metric: string) => {
    const row = cycle.reportedFigures.find(
      (figure) => figure.metric === metric && figure.mark === 'reported',
    );
    return row ? fromReport(row) : undefined;
  };
  const count = (metric: string): CycleFigure<number> => {
    const row = report(metric);
    return row &&
      typeof row.value === 'number' &&
      Number.isSafeInteger(row.value) &&
      row.value >= 0
      ? { ...row, value: row.value }
      : notImported('No current count has been imported.');
  };
  const money = (metric: string): CycleFigure<string> => {
    const row = report(metric);
    const value =
      row && typeof row.value === 'number' ? adaToLovelace(row.value) : null;
    return row && value !== null
      ? { ...row, value: value.toString() }
      : notImported('No current amount has been imported.');
  };
  const requested = money('requested_ada');
  const step = report('current_step');
  const end = report('current_step_ends_at');
  const currentStep: CycleFigure<{ key: string; endsAt: string }> =
    step &&
    end &&
    typeof step.value === 'string' &&
    typeof end.value === 'string' &&
    cycle.steps.some(({ key }) => key === step.value) &&
    step.source.url === end.source.url &&
    step.source.readAt === end.source.readAt &&
    stepDeadline.safeParse(end.value).success
      ? { ...step, value: { key: step.value, endsAt: end.value } }
      : notImported('No current step with a deadline has been imported.');
  const threshold = cyclePollThreshold(
    cycle.groupSlug,
    cycle.slug,
    cycle.pollThreshold,
  );
  const above = count('above_threshold_count');
  return {
    ...base,
    kind: 'open-per-proposal',
    cards: {
      submissions: { count: count('submitted_count'), requested },
      currentStep,
      poll:
        threshold && 'value' in above
          ? {
              ...above,
              value: {
                aboveThreshold: above.value,
                threshold: threshold.percent,
                comparison: threshold.comparison,
              },
            }
          : notImported(
              'No current result has been imported for this cycle’s poll threshold.',
            ),
      requestLimit: { requested, limit: money('budget_limit_ada') },
    },
  };
}

function recordSummary(cycle: FundingCycle) {
  const rows = cycle.proposalList?.rows ?? [];
  const first = rows[0]?.mirWithdrawal;
  if (!first)
    throw new ServiceUnavailableException(
      'The withdrawals of this record have not been imported.',
    );
  const { paid, withdrawals } = potTotal(rows, first.pot);
  return {
    kind: 'historical-record' as const,
    cards: {
      pot: first.pot,
      paid: measured(paid, first.source),
      withdrawals: measured(withdrawals, first.source),
    },
  };
}

@Injectable()
export class CycleSummaryService {
  private readonly logger = new Logger(CycleSummaryService.name);

  constructor(
    private readonly groups: FundingGroupsService,
    @Inject(VENDOR_CONTRACT_READER)
    private readonly vendor: VendorContractReader,
    @Inject(MANDATE_TALLY_READER) private readonly tally: MandateTallyReader,
  ) {}

  async read(groupSlug: string, cycleSlug: string): Promise<CycleSummary> {
    const { group, cycle } = await this.groups.findCycle(groupSlug, cycleSlug);
    const base: CycleSummaryBase = {
      group: group.slug,
      cycle: cycle.slug,
      bySource: [],
      series: {},
      reading: null,
      contracts: [],
    };
    if (
      group.fundingModel === 'per-proposal' &&
      (cycle.state === 'open' || cycle.state === 'not-started')
    )
      return openSummary(base, cycle);

    if (group.mechanism?.kind === 'genesis-keys')
      return { ...base, ...recordSummary(cycle) };

    const evidence = evidenceFor(group.slug, cycle.slug) ?? {};
    base.series = staticSeries(cycle, evidence);
    if (group.fundingModel === 'lump-sum') {
      const cards = await this.lumpSum(base, group, cycle, evidence);
      return { ...base, kind: 'lump-sum', cards };
    }

    const recorded = evidence.closed;
    const unknown = notImported(
      'No cycle governance measurements have been imported.',
    );
    const linked = recorded ? measured(recorded.linked) : unknown;
    const submitted =
      (recorded?.submitted && countFrom(cycle, recorded.submitted)) ??
      notImported('No complete submission count has been imported.');
    const awarded = recorded ? measured(recorded.awarded) : unknown;
    if (
      'value' in linked &&
      'value' in submitted &&
      submitted.value >= linked.value
    ) {
      base.series.onChain = {
        ...submitted,
        value: {
          linked: linked.value,
          notLinked: submitted.value - linked.value,
        },
      };
    }
    const payment = await this.readContracts(base, awarded);
    const returns = payment.returned;
    if (evidence.scopes) this.byScope(base, evidence.scopes, returns);
    if ('value' in awarded && 'value' in payment.distribution) {
      base.series.awardedAndDistributed = [
        {
          round: cycle.slug,
          amounts: measured(
            {
              awarded: awarded.value,
              distributed: payment.distribution.value.paid,
            },
            payment.distribution.source,
          ),
        },
      ];
    }
    if (payment.withdrawalsByMonth?.value.length)
      base.series.withdrawalsByMonth = payment.withdrawalsByMonth;
    const paid =
      'value' in payment.distribution
        ? { ...payment.distribution, value: payment.distribution.value.paid }
        : payment.distribution;
    const groupReports = reportsAnything(group, cycle);
    base.bySource = [
      compare(cycle, 'awarded_ada', awarded, groupReports),
      compare(cycle, 'distributed_ada', paid, groupReports),
      compare(
        cycle,
        'returned_ada',
        'value' in returns
          ? { ...returns, value: returns.value.amount }
          : returns,
        groupReports,
      ),
    ];
    return {
      ...base,
      kind: 'closed-per-proposal',
      cards: {
        reachedChain: { linked, submitted },
        governanceOutcome: recorded ? measured(recorded.governance) : unknown,
        awardedAndDistributed: {
          awarded,
          distribution: payment.distribution,
          paid,
        },
        returnedToTreasury: returns,
      },
    };
  }

  /** What each scope received and gave back, when its contracts could be read. */
  private byScope(
    base: CycleSummaryBase,
    scopes: Record<string, string>,
    returns: CycleFigure<Returns>,
  ) {
    const rows = Object.entries(scopes).flatMap(([id, label]) => {
      const ada = base.contracts
        .find(({ instanceId }) => instanceId === id)
        ?.assets?.find(({ unit }) => unit === LOVELACE);
      return ada
        ? [{ label, awarded: ada.received, returned: ada.returned }]
        : [];
    });
    if ('value' in returns && rows.length === Object.keys(scopes).length)
      base.series.byScope = measured(rows, returns.source);
  }

  /** Reads the cycle's contracts, and puts what they say about the whole cycle on `base`. */
  private async readContracts(
    base: CycleSummaryBase,
    awarded: CycleFigure<string>,
  ): Promise<Omit<VendorContractFigures, 'reading' | 'contracts'>> {
    const { group, cycle } = base;
    try {
      const { reading, contracts, ...figures } = await this.vendor.read(
        group,
        cycle,
        'value' in awarded ? awarded.value : null,
      );
      if ('value' in figures.distribution && 'value' in awarded) {
        const { paid, scheduled, paused, cancelled, unmatched } =
          figures.distribution.value;
        const parts = [paid, scheduled, paused, cancelled, unmatched];
        if (
          parts.some((part) => !/^\d+$/.test(part)) ||
          parts.reduce((total, part) => total + BigInt(part), 0n) !==
            BigInt(awarded.value)
        )
          throw new Error('Inconsistent award distribution');
      }
      base.reading = reading;
      base.contracts = contracts;
      if ('value' in figures.returned)
        base.series.returnedToTreasury = figures.returned;
      return figures;
    } catch (error) {
      this.logger.warn(
        `Cycle vendor contract figures could not be read for ${group}/${cycle}: ${reasonOf(error)}`,
      );
      const unread = failed('Cycle vendor contract figures could not be read.');
      return { distribution: unread, returned: unread };
    }
  }

  private async lumpSum(
    base: CycleSummaryBase,
    group: FundingGroup,
    cycle: FundingCycle,
    evidence: Evidence,
  ) {
    const snapshot = evidence.lump;
    const unknown = notImported('No figure has been imported for this cycle.');
    const mandate =
      snapshot && snapshot.actionId === cycle.mandateActionId
        ? snapshot
        : undefined;
    const received = mandate ? measured(mandate.received) : unknown;
    const action = mandate
      ? measured({ id: mandate.actionId, enactedOn: mandate.enactedOn })
      : unknown;
    const vote = cycle.mandateActionId
      ? await this.readTally(cycle.mandateActionId)
      : unknown;
    const notPublishedByGroup = snapshot?.recipientFiguresUnpublished
      ? notPublished(
          'Recipient awards and payments are not published.',
          primeProposal,
        )
      : unknown;
    const made =
      snapshot?.awards === undefined
        ? notPublishedByGroup
        : measured(snapshot.awards, transactionSnapshot);
    const applications =
      snapshot?.applications === undefined
        ? notPublishedByGroup
        : (countFrom(cycle, snapshot.applications) ?? unknown);
    const distributed =
      snapshot?.distributed === undefined
        ? notPublishedByGroup
        : measured(snapshot.distributed, transactionSnapshot);
    // A programme paid through a treasury contract has milestones to read. The other
    // lump sums left for the group's own wallet, where tracking stops.
    const labels = evidence.releaseLabels;
    const programme = labels && (await this.readContracts(base, received));
    let releasedToProgramme: CycleFigure<string> = unknown;
    if (programme) {
      const { distribution, milestones } = programme;
      releasedToProgramme =
        'value' in distribution
          ? { ...distribution, value: distribution.value.paid }
          : distribution;
      if (milestones)
        base.series.releases = {
          ...milestones,
          value: milestones.value.map(({ position, label, ...row }) => ({
            label: labels[position - 1] ?? label,
            ...row,
          })),
        };
    }
    if ('value' in distributed && 'value' in made) {
      // The registered round's award and distribution are the same transaction.
      base.series.awardedAndDistributed = [
        {
          round: cycle.slug,
          amounts: {
            ...distributed,
            value: {
              awarded: distributed.value,
              distributed: distributed.value,
            },
          },
        },
      ];
    }
    const groupReports = reportsAnything(group, cycle);
    const returns =
      programme?.returned ??
      base.series.returnedToTreasury ??
      notImported('No scoped treasury scan has been imported.');
    base.bySource = [
      compare(cycle, 'lump_sum_ada', received, groupReports),
      compare(cycle, 'awards_count', made, groupReports),
      compare(cycle, 'distributed_ada', distributed, groupReports),
      compare(
        cycle,
        'returned_ada',
        'value' in returns
          ? { ...returns, value: returns.value.amount }
          : returns,
        groupReports,
      ),
    ];
    return {
      lumpSum: { received, action, vote },
      awards: { made, applications },
      distribution: { distributed, received, releasedToProgramme },
      returnedToTreasury: returns,
    };
  }

  private async readTally(id: string): Promise<CycleFigure<GovernanceTally>> {
    try {
      const tally = await this.tally(id);
      if (!tally)
        return notImported('The mandate action tally has not been indexed.');
      const {
        votingBodies,
        securityRelevant,
        bootstrapPhase,
        tallyState,
        evaluationEpoch,
        tallies,
      } = tally;
      const value: GovernanceTally = {
        votingBodies,
        securityRelevant,
        bootstrapPhase,
        tallyState,
        evaluationEpoch,
        tallies,
      };
      return measured(value, {
        name: '1694.io governance action tally',
        url: `/proposals/${encodeURIComponent(id)}`,
        readAt: new Date().toISOString().slice(0, 10),
      });
    } catch (error) {
      this.logger.warn(
        `Cycle mandate tally could not be read for ${id}: ${reasonOf(error)}`,
      );
      return failed('Cycle mandate tally could not be read.');
    }
  }
}
