import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { agreementPaid } from 'src/actions-proposals/agreement.contract';
import { CycleProposalsService } from 'src/actions-proposals/cycle-proposals.service';
import { EkklesiaResultsReader } from 'src/actions-proposals/ekklesia-results.reader';
import { requestedFigure } from 'src/actions-proposals/proposal-funding';
import type {
  ProposalFigure,
  ProposalListRow,
} from 'src/actions-proposals/proposal-list.contract';
import { SyncedProposalsReader } from 'src/actions-proposals/synced-proposals.reader';
import { decimal } from 'src/entity-registry/entity-awards';
import type { EntityProposalRow } from 'src/entity-registry/entity-proposals.reader';
import { canonicalActionId } from 'src/governance/action-id';
import { trackedRef } from 'src/treasury-contracts/action-distribution';
import type {
  getBudgetProposal,
  ProposalSummary,
} from './budget-proposals.routes';
import type { Figure, RouteAnswer } from './contract';
import { PublicEntities, SiteLinks } from './entity-readers';
import { unknownInput } from './public-route';
import { orUnavailable, unavailable } from './strict-gateway';

type ProposalRecord = RouteAnswer<typeof getBudgetProposal>['data'];
type Listed = Awaited<ReturnType<CycleProposalsService['select']>>;

const toFigure = (stored: ProposalFigure): Figure | null =>
  'value' in stored
    ? {
        amount: decimal(stored.value),
        unit: stored.unit,
        source: stored.source,
      }
    : null;

/** An agreement can be in another currency than ada, which its row then leaves out. */
function awardedOf({ agreement, awarded }: ProposalListRow): Figure | null {
  if (!agreement || agreement.total === null) return toFigure(awarded);
  const { total, currency, source } = agreement;
  return { amount: decimal(total), unit: currency, source };
}

function paidOf(row: ProposalListRow): Figure | null {
  // The stored figure of a tracked withdrawal is old: the site reads its contracts.
  if (trackedRef(row)) return null;
  if (!row.agreement) return toFigure(row.paid);
  const { currency, source } = row.agreement;
  return {
    amount: decimal(agreementPaid(row.agreement)),
    unit: currency,
    source,
  };
}

function pollOf(
  row: ProposalListRow,
  closed: boolean,
): ProposalSummary['poll'] {
  if (row.memberRequest) {
    const { yes, no, abstain } = row.memberRequest.votes;
    return {
      voters: 'members',
      state: 'final',
      responses: yes + no + abstain,
      yesPercent:
        yes + no === 0 ? null : Math.round((yes * 10_000) / (yes + no)) / 100,
    };
  }
  if (row.upstreamPoll) {
    const { state, responses, yesShare } = row.upstreamPoll;
    return {
      voters: 'dreps',
      state: state === 'historical-final' ? 'final' : state,
      responses,
      yesPercent: yesShare,
    };
  }
  return (
    row.poll && {
      voters: 'dreps',
      state: closed ? 'final' : 'live',
      responses: row.poll.responses,
      yesPercent: row.poll.yesShare,
    }
  );
}

/** The proposals of a cycle as the site lists them, picked down to what `/v1` promises. */
@Injectable()
export class BudgetProposals {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly cycles: CycleProposalsService,
    private readonly upstream: SyncedProposalsReader,
    private readonly results: EkklesiaResultsReader,
    private readonly entities: PublicEntities,
    private readonly links: SiteLinks,
  ) {}

  async list(query: {
    group: string;
    cycle: string;
    q: string;
    page: number;
    pageSize: number;
  }) {
    const listed = await this.cycles.select({
      group: query.group,
      cycle: query.cycle,
    });
    // The site shows another group or cycle instead of one it does not know.
    const { corrections } = listed.scope;
    if (corrections.group) throw unknownInput('group', 'No such funding group');
    if (corrections.cycle || !listed.scope.cycle)
      throw unknownInput('cycle', 'This group has no such cycle');
    // Not the site's search: that one also finds the wallet that was paid.
    const words = query.q.trim().toLowerCase();
    const rows = listed.rows.filter((row) =>
      `${row.title}\n${row.vendor?.value ?? ''}`.toLowerCase().includes(words),
    );
    const start = (query.page - 1) * query.pageSize;
    return {
      total: rows.length,
      readAt: listed.readAt,
      rows: await this.summaries(
        listed,
        rows.slice(start, start + query.pageSize),
      ),
    };
  }

  async record(id: string): Promise<{ data: ProposalRecord; readAt: string }> {
    const matches = [
      ...(await this.db.query<
        { group_slug: string; slug: string; id: string }[]
      >(
        `SELECT c.group_slug,c.slug,r->>'id' AS id FROM funding_cycles c
         CROSS JOIN LATERAL jsonb_array_elements(COALESCE(c.record->'proposalList'->'rows','[]'::jsonb)) r
         WHERE r->>'id'=$1 OR COALESCE(r->'detail'->'legacyIds','[]'::jsonb) ? $1`,
        [id],
      )),
      ...(await this.upstream.memberships(id)).map((cycle) => ({
        ...cycle,
        id,
      })),
    ];
    if (!matches.length) throw new NotFoundException('No such budget proposal');
    const cycles = new Set(
      matches.map((match) => `${match.group_slug}/${match.slug}`),
    );
    if (cycles.size > 1) throw unavailable('Cycle of the proposal');
    const listed = await this.cycles.select({
      group: matches[0].group_slug,
      cycle: matches[0].slug,
    });
    const ids = new Set(matches.map((match) => match.id));
    const rows = listed.rows.filter(
      (row) =>
        ids.has(row.id) ||
        ids.has(row.upstream?.moduleId) ||
        ids.has(row.upstream?.ekklesiaId),
    );
    if (rows.length !== 1) throw unavailable('Proposal');
    const [row] = rows;
    const [[summary], text] = await Promise.all([
      this.summaries(listed, rows),
      this.text(listed, row),
    ]);
    return {
      readAt: listed.readAt,
      data: {
        ...summary,
        ...text,
        poll: summary.poll && (await this.pollRecord(row, summary.poll)),
      },
    };
  }

  /**
   * The proposals tied to one entity, which can be in several cycles. Each comes from
   * the list of its cycle: a stored row alone lacks the poll and what the proposer sent.
   */
  async ofEntity(
    ties: readonly Pick<EntityProposalRow, 'id' | 'group' | 'cycle'>[],
    entity: ProposalSummary['entity'],
  ): Promise<ProposalSummary[]> {
    const cycles = new Map<string, Promise<Listed>>();
    return Promise.all(
      ties.map(async ({ id, group, cycle }) => {
        const key = `${group.slug}/${cycle.slug}`;
        if (!cycles.has(key))
          cycles.set(
            key,
            this.cycles.select({ group: group.slug, cycle: cycle.slug }),
          );
        const listed = await cycles.get(key);
        const row = listed.rows.find((candidate) => candidate.id === id);
        if (!row) throw unavailable('Proposal');
        return this.summary(listed, row, entity);
      }),
    );
  }

  private async summaries(listed: Listed, rows: Listed['rows']) {
    const { group, cycle } = listed.scope;
    const entities = await this.entities.ofProposals(
      group.slug,
      cycle.slug,
      rows.map((row) => row.id),
    );
    return rows.map((row) =>
      this.summary(listed, row, entities.get(row.id) ?? null),
    );
  }

  private summary(
    { scope: { group, cycle } }: Listed,
    row: Listed['rows'][number],
    entity: ProposalSummary['entity'],
  ): ProposalSummary {
    return {
      id: row.id,
      kind: row.kind,
      title: row.title,
      proposer: row.vendor?.value ?? row.grant?.grantee ?? null,
      group,
      cycle,
      status: row.status,
      entity,
      requested: toFigure(requestedFigure(row)),
      awarded: awardedOf(row),
      paid: paidOf(row),
      governanceActionId: row.action && canonicalActionId(row.action.id),
      poll: pollOf(row, cycle.state === 'closed'),
      url: this.links.proposal(row.id),
    };
  }

  private async text({ scope }: Listed, row: ProposalListRow) {
    const id = row.upstream?.moduleId ?? row.upstream?.ekklesiaId;
    const synced = id
      ? (
          await this.upstream.read(scope.group.slug, scope.cycle, [])
        ).details.get(id)
      : null;
    return {
      summary:
        synced?.summary ??
        row.memberRequest?.summary ??
        row.agreement?.summary ??
        row.grant?.deliverable ??
        null,
      rationale: synced?.rationale ?? null,
    };
  }

  private async pollRecord(
    row: ProposalListRow,
    poll: NonNullable<ProposalSummary['poll']>,
  ): Promise<ProposalRecord['poll']> {
    if (row.memberRequest) {
      const { votes } = row.memberRequest;
      return {
        ...poll,
        certifiedAt: null,
        options: (['yes', 'no', 'abstain'] as const).map((option) => ({
          option,
          responses: votes[option],
          votingPowerLovelace: null,
        })),
        threshold: null,
      };
    }
    if (!row.upstreamPoll)
      return { ...poll, certifiedAt: null, options: [], threshold: null };
    // The row has a result, so not finding one is a failure and no 404.
    const tally = await orUnavailable(
      'Poll result',
      this.results.tally(row.upstream.moduleId ?? row.upstream.ekklesiaId),
    );
    return {
      ...poll,
      certifiedAt: tally.certifiedAt,
      options: tally.options.map(({ label, count, votingPower }) => ({
        option: label.toLowerCase() as Lowercase<typeof label>,
        responses: count,
        votingPowerLovelace: votingPower,
      })),
      threshold: tally.threshold,
    };
  }
}
