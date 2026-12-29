import {
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  actionRef,
  GatewayActions,
  mapBounded,
  type ActionList,
  type GatewayAction,
} from '../governance/gateway-actions';
import { gatewayFailureReason } from '../governance/gateway-failure';
import { epochCalendar } from '../common/epoch-calendar';
import { clampedPeriod } from './analytics-period';
import { GatewayTreasuryDonations } from './gateway-treasury-donations';
import { GatewayTreasuryFlow } from './gateway-treasury-flow';
import { MAINNET_NET_CHANGE_LIMIT } from './net-change-limit';
import { TREASURY_GROUPS_SQL, TREASURY_RECIPIENTS_SQL } from './analytics.sql';
import { ACTIONS_ON_RECORD_FROM, GatewayTreasury } from './gateway-treasury';
import {
  readDistributionRecord,
  treasuryDistribution,
  unreadDistribution,
  type EnactedPayout,
} from './treasury-distribution';
import type { TreasuryQuery } from './analytics.schemas';
import type {
  AnalyticsPart,
  AnalyticsSource,
  AmountCount,
  TreasuryAnalytics,
  TreasuryGroupData,
  TreasuryRecipientData,
  TreasuryWithdrawalData,
} from './analytics.types';

/** A treasury withdrawal action with its exact requested total. */
export type WithdrawalAction = {
  ref: string;
  submittedEpoch: number;
  enactedEpoch: number | null;
  ratifiedEpoch: number | null;
  droppedEpoch: number | null;
  expiredEpoch: number | null;
  expiration: number | null;
  amount: string;
  recipients: EnactedPayout['recipients'];
};
type RecipientRow = { action: string; slug: string; name: string };
type GroupRow = {
  slug: string;
  name: string;
  links: { action: string; url: string; readAt: string }[];
};
const POTS_SOURCE = 'Cardano gateway / treasury';
const WITHDRAWAL_SOURCE = 'Cardano gateway / proposals';
const GROUP_SOURCE = 'curated funding groups / Cardano gateway proposals';
const DISTRIBUTION_SOURCE = 'Cardano treasury contracts';
const RECIPIENT_SOURCE =
  'treasury-funded entities (recipient ties) / Cardano gateway proposals';
const amountCount = (): AmountCount => ({ amount: '0', count: 0 });
function add(target: AmountCount, amount: string) {
  target.amount = (BigInt(target.amount) + BigInt(amount)).toString();
  target.count++;
}
function part<T>(
  source: AnalyticsSource,
  onRecordFrom: number | null,
  data: T | null,
  reasons: string[] = [],
): AnalyticsPart<T> {
  let status: AnalyticsPart<T>['status'] = 'complete';
  if (data === null) status = 'unavailable';
  else if (reasons.length) status = 'partial';
  return { status, source, onRecordFrom, data, reasons };
}
const failed = <T>(name: string, reason: string): AnalyticsPart<T> =>
  part<T>(
    { name, latestEpoch: null, readAt: null, readAtKind: null },
    null,
    null,
    [reason],
  );
const occurred = (epoch: number | null, to: number) =>
  epoch !== null && epoch <= to;
/** Withdrawals enacted within the period; the by-group and by-recipient cards share it. */
const enactedIn = (proposals: WithdrawalAction[], from: number, to: number) =>
  proposals.filter(
    (p) =>
      p.enactedEpoch !== null && p.enactedEpoch >= from && p.enactedEpoch <= to,
  );

/** Buckets each action by its lifecycle as of `to`, never counting later events. */
export function withdrawalData(
  rows: WithdrawalAction[],
  from: number,
  to: number,
  start: number,
): TreasuryWithdrawalData {
  const data: TreasuryWithdrawalData = {
    series: [],
    period: amountCount(),
    requested: amountCount(),
    enacted: amountCount(),
    inVoting: amountCount(),
    expired: amountCount(),
    other: amountCount(),
  };
  const perEpoch = new Map<number, AmountCount>();
  let running = 0n;
  for (const p of rows) {
    if (p.submittedEpoch > to) continue;
    add(data.requested, p.amount);
    if (p.enactedEpoch !== null && p.enactedEpoch <= to) {
      add(data.enacted, p.amount);
      if (p.enactedEpoch < from) running += BigInt(p.amount);
      else {
        const bucket = perEpoch.get(p.enactedEpoch) ?? amountCount();
        add(bucket, p.amount);
        perEpoch.set(p.enactedEpoch, bucket);
        add(data.period, p.amount);
      }
    } else if (
      occurred(p.expiredEpoch, to) ||
      (p.expiration !== null &&
        p.expiration < to &&
        !occurred(p.ratifiedEpoch, to) &&
        !occurred(p.droppedEpoch, to))
    )
      add(data.expired, p.amount);
    else if (!occurred(p.ratifiedEpoch, to) && !occurred(p.droppedEpoch, to))
      add(data.inVoting, p.amount);
    else add(data.other, p.amount);
  }
  for (let epoch = Math.max(from, start); epoch <= to; epoch++) {
    const bucket = perEpoch.get(epoch) ?? amountCount();
    running += BigInt(bucket.amount);
    data.series.push({ epoch, ...bucket, runningTotal: running.toString() });
  }
  return data;
}

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    @Inject(ConfigService) private readonly config: ConfigService,
    @Inject(GatewayTreasury) private readonly treasuryReader: GatewayTreasury,
    @Inject(GatewayActions) private readonly actions: GatewayActions,
    @Inject(GatewayTreasuryFlow)
    private readonly treasuryFlow: GatewayTreasuryFlow,
    @Inject(GatewayTreasuryDonations)
    private readonly treasuryDonations: GatewayTreasuryDonations,
  ) {}

  async treasury(query: TreasuryQuery): Promise<TreasuryAnalytics> {
    const network = this.config.get<string>('CARDANO_NETWORK');
    if (network !== 'mainnet' && network !== 'preview')
      throw new ServiceUnavailableException(
        'Treasury analytics is not configured for this network',
      );
    const chainEpoch = await this.treasuryReader.tip();
    if (chainEpoch === null)
      throw new ServiceUnavailableException('The current epoch is unavailable');
    const clamped = clampedPeriod(query, chainEpoch);
    const { from, to } = clamped;
    const period = { ...clamped, horizonSource: 'chain' as const };
    const [
      potRows,
      withdrawalResult,
      groupResult,
      flow,
      donations,
      recipientResult,
      distributionResult,
    ] = await Promise.all([
      this.treasuryReader.pots(from, to),
      this.settle(
        WITHDRAWAL_SOURCE,
        this.actions.listActions({ type: 'treasury_withdrawals' }),
      ),
      this.settle(GROUP_SOURCE, this.db.query<GroupRow[]>(TREASURY_GROUPS_SQL)),
      this.treasuryFlow.read(from, to, chainEpoch),
      this.treasuryDonations.read(from, to),
      this.settle(
        RECIPIENT_SOURCE,
        this.db.query<RecipientRow[]>(TREASURY_RECIPIENTS_SQL, [network]),
      ),
      network === 'mainnet'
        ? this.settle(
            DISTRIBUTION_SOURCE,
            readDistributionRecord(this.db, epochCalendar(this.config)),
          )
        : null,
    ]);

    const latestPot = potRows.at(-1);
    const potSource: AnalyticsSource = {
      name: POTS_SOURCE,
      readAtKind: 'record_update',
      latestEpoch: latestPot?.tipEpoch ?? null,
      readAt: latestPot ? new Date(latestPot.updatedAt).toISOString() : null,
    };
    const potReasons = potRows.length !== to - from + 1 ? ['history_gap'] : [];
    const pots = potRows.length
      ? part(
          potSource,
          null,
          potRows.map((p) => ({
            epoch: p.epoch,
            balance: p.treasury,
            reserves: p.reserves,
            fees: p.fees,
            depositsStake: p.depositsStake,
            depositsDrep: p.depositsDrep,
            depositsProposal: p.depositsProposal,
          })),
          potReasons,
        )
      : failed<TreasuryAnalytics['pots']['data']>(
          POTS_SOURCE,
          'source_unavailable',
        );

    const withdrawalList = withdrawalResult.ok ? withdrawalResult.value : null;
    const actionRows = withdrawalList
      ? await this.withdrawalActions(withdrawalList)
      : null;
    const proposalSource: AnalyticsSource = {
      name: WITHDRAWAL_SOURCE,
      readAtKind: 'record_update',
      latestEpoch: withdrawalList?.epoch ?? null,
      readAt: withdrawalList
        ? new Date(withdrawalList.updatedAt).toISOString()
        : null,
    };
    const proposalTo = withdrawalList ? Math.min(to, withdrawalList.epoch) : to;
    const proposalReasons = [
      ...(withdrawalList && to > withdrawalList.epoch
        ? ['proposals_behind']
        : []),
      ...(actionRows?.missing
        ? [`withdrawal_amount_gap:${actionRows.missing}`]
        : []),
    ];
    const proposals = actionRows?.rows ?? null;
    const governanceStart =
      network === 'mainnet'
        ? ACTIONS_ON_RECORD_FROM
        : Math.min(...(proposals ?? []).map((p) => p.submittedEpoch), to);
    const withdrawals = proposals
      ? part(
          proposalSource,
          governanceStart,
          withdrawalData(proposals, from, proposalTo, governanceStart),
          proposalReasons,
        )
      : part<TreasuryWithdrawalData>(proposalSource, governanceStart, null, [
          'source_read_failed',
        ]);
    if (
      pots.data === null &&
      withdrawals.data === null &&
      flow.out.data === null &&
      donations.data === null
    )
      throw new ServiceUnavailableException(
        'Treasury analytics sources are unavailable',
      );

    const limit = MAINNET_NET_CHANGE_LIMIT;
    const complete = proposals !== null && !actionRows?.missing;
    const netChangeLimit: TreasuryAnalytics['netChangeLimit'] =
      network !== 'mainnet'
        ? failed('curated Net Change Limit', 'no_curated_limit_for_network')
        : part(
            {
              ...proposalSource,
              name: `curated Net Change Limit / ${WITHDRAWAL_SOURCE}`,
            },
            limit.firstEpoch,
            {
              ...limit,
              inForce: to >= limit.firstEpoch && to <= limit.lastEpoch,
              throughEpoch: Math.min(proposalTo, limit.lastEpoch),
              // A sum with a missing amount would understate the limit's use.
              withdrawn: complete
                ? proposals
                    .filter(
                      (p) =>
                        p.enactedEpoch !== null &&
                        p.enactedEpoch >= limit.firstEpoch &&
                        p.enactedEpoch <= Math.min(proposalTo, limit.lastEpoch),
                    )
                    .reduce((n, p) => n + BigInt(p.amount), 0n)
                    .toString()
                : null,
            },
            proposals ? proposalReasons : ['withdrawals_unavailable'],
          );
    // The treasury contracts are on Mainnet, so no other network has figures (#864, "Preview").
    let distribution: TreasuryAnalytics['distribution'] = null;
    if (distributionResult)
      distribution = distributionResult.ok
        ? treasuryDistribution(
            distributionResult.value,
            complete
              ? proposals.flatMap(({ enactedEpoch, recipients }) =>
                  enactedEpoch === null
                    ? []
                    : [{ epoch: enactedEpoch, recipients }],
                )
              : null,
            from,
            to,
          )
        : unreadDistribution('source_read_failed');
    return {
      network,
      chainEpoch,
      period,
      pots,
      income: flow.income,
      donations,
      out: flow.out,
      withdrawals,
      netChangeLimit,
      byGroup: this.groups(
        groupResult.ok ? groupResult.value : null,
        proposals,
        from,
        proposalTo,
        proposalSource,
        proposalReasons,
        network === 'mainnet' ? 571 : governanceStart,
      ),
      byRecipient: this.recipients(
        recipientResult.ok ? recipientResult.value : null,
        proposals,
        from,
        proposalTo,
        proposalSource,
        proposalReasons,
        network === 'mainnet' ? 571 : governanceStart,
      ),
      distribution,
    };
  }

  /** Amounts come from the shared per-action cache; a failed one is a counted gap. */
  private async withdrawalActions(withdrawalList: ActionList) {
    const actions = withdrawalList.actions.filter(
      (a): a is GatewayAction & { submitted_epoch: number } =>
        a.governance_type === 'treasury_withdrawals' &&
        a.submitted_epoch !== null,
    );
    let missing = 0;
    const rows = await mapBounded(actions, async (a) => {
      try {
        const recipients = await this.actions.withdrawals(a);
        const amount = recipients.reduce(
          (n, w) => n + BigInt(w.amountLovelace),
          0n,
        );
        return {
          ref: actionRef(a),
          submittedEpoch: a.submitted_epoch,
          enactedEpoch: a.enacted_epoch,
          ratifiedEpoch: a.ratified_epoch,
          droppedEpoch: a.dropped_epoch,
          expiredEpoch: a.expired_epoch,
          expiration: a.expiration,
          amount: amount.toString(),
          recipients,
        } satisfies WithdrawalAction;
      } catch (error) {
        missing++;
        this.sourceFailed(WITHDRAWAL_SOURCE, error);
        return null;
      }
    });
    return {
      rows: rows.filter((r): r is WithdrawalAction => r !== null),
      missing,
    };
  }

  /** A source that fails is logged and reported as unavailable, never thrown. */
  private settle<T>(source: string, read: Promise<T>) {
    return read.then(
      (value) => ({ ok: true as const, value }),
      (error: unknown) => {
        this.sourceFailed(source, error);
        return { ok: false as const };
      },
    );
  }

  /** Responses carry only a bounded reason; the cause stays in the server log. */
  private sourceFailed(source: string, error: unknown) {
    this.logger.warn(
      `Treasury analytics source ${source} failed: ${gatewayFailureReason(error)}`,
    );
  }

  private groups(
    rows: GroupRow[] | null,
    proposals: WithdrawalAction[] | null,
    from: number,
    to: number,
    source: AnalyticsSource,
    reasons: string[],
    start: number,
  ): AnalyticsPart<TreasuryGroupData> {
    if (!rows) return failed(GROUP_SOURCE, 'source_read_failed');
    if (!proposals) return failed(GROUP_SOURCE, 'withdrawals_unavailable');
    const groups = rows.map((g) => ({
      slug: g.slug,
      name: g.name,
      ...amountCount(),
      sources: [
        ...new Map(
          g.links.map((l) => [
            `${l.url}:${l.readAt}`,
            { url: l.url, readAt: l.readAt },
          ]),
        ).values(),
      ],
    }));
    const groupsByAction = new Map<string, Set<string>>();
    const groupAmounts = new Map(groups.map((g) => [g.slug, g]));
    for (const g of rows)
      for (const link of g.links) {
        const slugs = groupsByAction.get(link.action) ?? new Set<string>();
        slugs.add(g.slug);
        groupsByAction.set(link.action, slugs);
      }
    const noGroupLinked = amountCount();
    let total = 0n;
    let ambiguous = false;
    for (const p of enactedIn(proposals, from, to)) {
      const links = [...(groupsByAction.get(p.ref) ?? [])];
      if (links.length === 1) add(groupAmounts.get(links[0]), p.amount);
      else {
        add(noGroupLinked, p.amount);
        if (links.length > 1) ambiguous = true;
      }
      total += BigInt(p.amount);
    }
    return part(
      { ...source, name: GROUP_SOURCE },
      start,
      { groups, noGroupLinked, total: total.toString() },
      [...reasons, ...(ambiguous ? ['ambiguous_group_links'] : [])],
    );
  }

  /**
   * Each enacted withdrawal goes to the one entity tied to it as recipient. An administrator
   * (Intersect for the budget it runs, for example) never takes an action it does not receive;
   * an action with several recipients is shown as shared, never split.
   */
  private recipients(
    rows: RecipientRow[] | null,
    proposals: WithdrawalAction[] | null,
    from: number,
    to: number,
    source: AnalyticsSource,
    reasons: string[],
    start: number,
  ): AnalyticsPart<TreasuryRecipientData> {
    if (!rows) return failed(RECIPIENT_SOURCE, 'source_read_failed');
    if (!proposals) return failed(RECIPIENT_SOURCE, 'withdrawals_unavailable');
    const recipients = new Map<
      string,
      TreasuryRecipientData['recipients'][number]
    >();
    const byAction = new Map<string, Set<string>>();
    for (const row of rows) {
      if (!recipients.has(row.slug))
        recipients.set(row.slug, {
          slug: row.slug,
          name: row.name,
          ...amountCount(),
        });
      const slugs = byAction.get(row.action) ?? new Set<string>();
      slugs.add(row.slug);
      byAction.set(row.action, slugs);
    }
    const sharedBetweenEntities = amountCount();
    const noRecipientLinked = amountCount();
    let total = 0n;
    for (const p of enactedIn(proposals, from, to)) {
      const slugs = [...(byAction.get(p.ref) ?? [])];
      if (slugs.length === 1) add(recipients.get(slugs[0]), p.amount);
      else
        add(slugs.length ? sharedBetweenEntities : noRecipientLinked, p.amount);
      total += BigInt(p.amount);
    }
    return part(
      { ...source, name: RECIPIENT_SOURCE },
      start,
      {
        recipients: [...recipients.values()]
          .filter((r) => r.count > 0)
          .sort((a, b) => a.name.localeCompare(b.name)),
        sharedBetweenEntities,
        noRecipientLinked,
        total: total.toString(),
      },
      reasons,
    );
  }
}
