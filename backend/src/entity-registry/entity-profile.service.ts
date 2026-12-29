import {
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import { z } from 'zod';
import { catalystGroupsFor, hasCatalystProposals } from './catalyst-groups';
import type { AwardItem, EntityFunds } from './entity-funds.contract';
import { awardedTotals, awardItems } from './entity-totals';
import { CatalystProposalsService } from './catalyst-proposals.service';
import { EntityFundsService } from './entity-funds.service';
import { readPublicLinks } from '../entity-wallet-links/entity-wallet-links.public';
import { entityNetwork } from './entity-network';
import { publicEntityLogoSchema } from './entity-registry.schema';
import { actionFreshness } from '../governance-actions/governance-action-freshness';
import {
  readActionSummaries,
  type ActionSummary,
} from '../governance-actions/action-summaries';
import { GatewayActions } from '../governance/gateway-actions';
import { GovernanceService } from '../governance/governance.service';
import { FundingGroupsService } from '../funding-groups/funding-groups.service';
import { SyncedProposalsReader } from '../actions-proposals/synced-proposals.reader';
import {
  proposalListSchema,
  type ProposalListRow,
} from '../actions-proposals/proposal-list.contract';
import { proposalFunding } from '../actions-proposals/proposal-funding';
import {
  rowDistribution,
  trackedRef,
} from '../treasury-contracts/action-distribution';
import { readTreasuryRecord } from '../treasury-contracts/treasury-record.reader';
import {
  ENTITY_ACTIONS_SQL,
  ENTITY_PROPOSALS_SQL,
  ENTITY_RECORD_SQL,
} from './entity-profile.sql';
import {
  entityPage,
  publicEntityChanges,
  type EntityAction,
  type EntityPageQuery,
  type EntityProfile,
  type EntityProposal,
  type EntityRedirect,
  type PublicEntityRecord,
  type SourcedDetail,
} from './entity-profile.contract';

type Identity = {
  id: string;
  slug: string;
  kind: EntityProfile['identity']['kind']['value'];
  status: EntityProfile['identity']['status']['value'];
  kind_source: 'public_record' | 'entity';
  kind_recorded_on: Date;
  status_recorded_on: Date;
};
type ActionTie = Pick<
  EntityAction,
  'id' | 'basis' | 'role' | 'shared' | 'recordedOn'
>;
type ProposalTies = {
  total: string;
  data: Array<{ source: string; id: string; matches: unknown[] }>;
};
type Detail = {
  field: string;
  value: unknown;
  source: 'public_record' | 'entity';
  recorded_on: string;
};
const proposalMatch = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  group: z.object({ slug: z.string(), name: z.string() }),
  cycle: z.object({ slug: z.string(), label: z.string() }),
  steps: z
    .array(
      z.object({ key: z.string(), label: z.string(), position: z.number() }),
    )
    .min(1),
  reachedSteps: z.array(z.string()).min(1),
  readAt: z.iso.date(),
  // Stored lists are validated on import and synced rows on projection.
  row: z.custom<ProposalListRow>(
    (row) => typeof row === 'object' && row !== null,
  ),
});
const preview = { page: 1, pageSize: 3 };
// Editorial snapshots have no ledger epoch; use a conservative month as their maximum age.
const EDITORIAL_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

@Injectable()
export class EntityProfileService {
  private readonly logger = new Logger(EntityProfileService.name);

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly config: ConfigService,
    private readonly governance: GovernanceService,
    private readonly funds: EntityFundsService,
    private readonly gateway: GatewayActions,
    @Optional() private readonly fundingGroups?: FundingGroupsService,
    @Optional() private readonly upstream?: SyncedProposalsReader,
    @Optional() private readonly catalyst?: CatalystProposalsService,
  ) {}

  private network() {
    return entityNetwork(this.config);
  }

  private async resolve(m: EntityManager, slug: string): Promise<Identity> {
    const rows = await m.query<Identity[]>(
      `SELECT e.id,e.slug,e.kind,e.status,e.kind_source,e.kind_recorded_on,e.status_recorded_on
      FROM entities e WHERE e.id=entity_by_slug($1)`,
      [slug],
    );
    if (!rows.length) throw new NotFoundException('Unknown entity');
    return rows[0];
  }

  private async actionPage(
    m: EntityManager,
    id: string,
    q: EntityPageQuery,
    chainEpoch: number | null,
  ) {
    const [row] = await m.query<Array<{ total: string; data: ActionTie[] }>>(
      ENTITY_ACTIONS_SQL,
      [id, this.network(), q.pageSize, (q.page - 1) * q.pageSize],
    );
    const summaries = row.data.length
      ? await readActionSummaries(
          this.gateway,
          row.data.map((tie) => tie.id),
          chainEpoch,
        )
      : new Map<string, ActionSummary>();
    const data = row.data.map(
      ({ id, basis, role, shared, recordedOn }): EntityAction => {
        const action = summaries.get(id.toLowerCase());
        return {
          id,
          type: action?.type ?? null,
          status: action?.status ?? null,
          title: action?.title ?? null,
          basis,
          role,
          shared,
          recordedOn,
        };
      },
    );
    return entityPage(data, Number(row.total), q);
  }

  private async proposalTies(m: EntityManager, id: string, q: EntityPageQuery) {
    const [ties] = await m.query<ProposalTies[]>(ENTITY_PROPOSALS_SQL, [
      id,
      this.network(),
      q.pageSize,
      (q.page - 1) * q.pageSize,
    ]);
    return ties;
  }

  /**
   * Call it after the transaction: upstream reads take their own connection, and a
   * transaction that waits for a second one can lock up the whole pool.
   */
  private async proposalPage(result: ProposalTies, q: EntityPageQuery) {
    // One read per cycle for the page, however many of its ties resolve upstream.
    const cycles = new Map<
      string,
      ReturnType<EntityProfileService['syncedCycle']>
    >();
    const resolved = await Promise.all(
      result.data.map(async (row) =>
        row.matches.length
          ? row.matches
          : [await this.syncedMatch(row.source, row.id, cycles)].filter(
              Boolean,
            ),
      ),
    );
    const proposals = resolved.map((matches) => {
      if (matches.length !== 1)
        throw new ServiceUnavailableException(
          'An entity proposal tie is missing or ambiguous.',
        );
      const parsed = proposalMatch.safeParse(matches[0]);
      if (!parsed.success)
        throw new ServiceUnavailableException(
          'An entity proposal snapshot is invalid.',
        );
      const p = parsed.data;
      if (p.reachedSteps.some((key) => !p.steps.some((s) => s.key === key)))
        throw new ServiceUnavailableException(
          'An entity proposal step is unknown.',
        );
      return p;
    });
    // One read for the page, so a distributed amount matches the proposal's own page.
    const refs = proposals.flatMap(({ row }) => trackedRef(row) ?? []);
    const record = refs.length ? await readTreasuryRecord(this.db, refs) : null;
    const data = proposals.map((p): EntityProposal => {
      const status = p.steps
        .filter((s) => p.reachedSteps.includes(s.key))
        .sort((a, b) => b.position - a.position)[0];
      return {
        id: p.id,
        title: p.title,
        group: p.group,
        cycle: p.cycle,
        status: { key: status.key, label: status.label },
        funding: proposalFunding(
          p.row,
          record && rowDistribution(p.row, record),
        ),
      };
    });
    return entityPage(data, Number(result.total), q);
  }

  /** A budget proposal that was submitted but never stored in its cycle, as the proposal page projects it. */
  private async syncedMatch(
    group: string,
    id: string,
    cycles: Map<string, ReturnType<EntityProfileService['syncedCycle']>>,
  ) {
    if (!this.fundingGroups || !this.upstream) return null;
    const memberships = await this.upstream.memberships(id);
    if (memberships.length !== 1 || memberships[0].group_slug !== group)
      return null;
    const key = `${group}/${memberships[0].slug}`;
    if (!cycles.has(key))
      cycles.set(key, this.syncedCycle(group, memberships[0].slug));
    const { funding, cycle, rows, source } = await cycles.get(key);
    const found = rows.filter(
      (r) =>
        r.id === id ||
        r.upstream?.moduleId === id ||
        r.upstream?.ekklesiaId === id,
    );
    if (found.length !== 1) return null;
    const readAt = source?.last_success_at ?? source?.frozen_at;
    return {
      id: found[0].id,
      title: found[0].title,
      group: { slug: funding.slug, name: funding.name },
      cycle: { slug: cycle.slug, label: cycle.label },
      steps: cycle.steps,
      reachedSteps: found[0].reachedSteps,
      readAt: readAt?.toISOString().slice(0, 10),
      row: found[0],
    };
  }

  private async syncedCycle(group: string, slug: string) {
    const { group: funding, cycle } = await this.fundingGroups.findCycle(
      group,
      slug,
    );
    const stored = cycle.proposalList
      ? proposalListSchema.safeParse(cycle.proposalList)
      : null;
    if (stored && !stored.success)
      throw new ServiceUnavailableException(
        'The cycle proposal snapshot is invalid.',
      );
    const { rows, source } = await this.upstream.read(
      group,
      cycle,
      stored?.data.rows ?? [],
    );
    return { funding, cycle, rows, source };
  }

  private async groups(m: EntityManager, id: string) {
    return m.query<Array<{ slug: string; name: string }>>(
      `SELECT g.slug,g.record->>'name' AS name FROM entity_groups eg JOIN funding_groups g ON g.slug=eg.group_slug WHERE eg.entity_id=$1 ORDER BY g.position,g.slug`,
      [id],
    );
  }

  async read(slug: string): Promise<EntityProfile | EntityRedirect> {
    const { ties, allFunds, chainEpoch, ...found } = await this.db.transaction(
      'REPEATABLE READ',
      (m) => this.readStored(m, slug),
    );
    if ('redirected' in found || !ties) return found;
    const [proposals, catalyst, titles] = await Promise.all([
      this.proposalPage(ties, preview),
      this.catalyst?.funding([found.slug]),
      this.awardTitles(allFunds, found.governanceActions.data, chainEpoch),
    ]);
    const funding = catalyst?.get(found.slug);
    const totals = awardedTotals(allFunds, funding);
    const items = awardItems(allFunds, funding)?.map((item): AwardItem =>
      item.kind === 'action'
        ? { ...item, title: titles.get(item.id.toLowerCase()) ?? null }
        : item,
    );
    return {
      ...found,
      proposals,
      ...(totals ? { awardedTotals: totals } : {}),
      ...(items ? { awardItems: items } : {}),
    };
  }

  /**
   * Titles of the actions that hold an award, reading only those not already on the page.
   * Call it after the transaction, so no connection waits on the gateway.
   */
  private async awardTitles(
    funds: EntityFunds | undefined,
    known: EntityAction[],
    chainEpoch: number | null,
  ): Promise<Map<string, string | null>> {
    const titles = new Map(
      known.map(({ id, title }) => [id.toLowerCase(), title]),
    );
    const items = funds?.kind === 'figures' ? (funds.awards?.items ?? []) : [];
    const refs = items.flatMap((item) =>
      item.kind === 'action' && !titles.has(item.id.toLowerCase())
        ? [item.id]
        : [],
    );
    if (!refs.length) return titles;
    const summaries = await readActionSummaries(this.gateway, refs, chainEpoch);
    for (const [ref, { title }] of summaries) titles.set(ref, title);
    return titles;
  }

  /** Everything of the profile but its proposals, whose ties it hands over. */
  private async readStored(
    m: EntityManager,
    slug: string,
  ): Promise<
    (EntityProfile | EntityRedirect) & {
      ties?: ProposalTies;
      allFunds?: EntityFunds;
      chainEpoch?: number | null;
    }
  > {
    const e = await this.resolve(m, slug);
    if (e.slug !== slug) return { slug: e.slug, redirected: true };
    const details = await m.query<Detail[]>(
      `SELECT field,value,source,recorded_on::text FROM entity_details WHERE entity_id=$1 ORDER BY field`,
      [e.id],
    );
    const get = <T>(field: string): SourcedDetail<T> | null => {
      const d = details.find((d) => d.field === field);
      return d
        ? { value: d.value as T, source: d.source, recordedOn: d.recorded_on }
        : null;
    };
    const name = get<string>('name');
    if (!name || typeof name.value !== 'string')
      throw new ServiceUnavailableException(
        'The public entity name is unavailable.',
      );
    const groups = await this.groups(m, e.id);
    const dreps = await m.query<Array<{ id: string; network: string }>>(
      `SELECT drep_id AS id,network FROM entity_dreps WHERE entity_id=$1 AND network=$2 ORDER BY drep_id`,
      [e.id, this.network()],
    );
    const chainEpoch = await this.governance.getChainEpoch();
    const governanceActions = await this.actionPage(
      m,
      e.id,
      preview,
      chainEpoch,
    );
    const ties = groups.length
      ? null
      : await this.proposalTies(m, e.id, preview);
    const [{ read_at }] = await m.query<Array<{ read_at: Date }>>(
      'SELECT transaction_timestamp() AS read_at',
    );
    const funds = groups.length
      ? null
      : (
          await this.funds.read([e.id], this.network(), { db: m, chainEpoch })
        ).get(e.id);
    if (!groups.length && funds?.kind !== 'figures')
      throw new ServiceUnavailableException(
        'The entity funds view changed. Try again.',
      );
    const dates = [
      e.kind_recorded_on.toISOString(),
      e.status_recorded_on.toISOString(),
      ...details.map((d) => d.recorded_on),
    ];
    if (funds?.kind === 'figures') {
      for (const figure of [funds.awarded, funds.distributed, funds.returned]) {
        if ('source' in figure)
          dates.push(
            figure.source.kind === 'entity'
              ? figure.source.recordedOn
              : figure.source.readAt,
          );
        if (figure.kind === 'milestones') dates.push(figure.readAt);
      }
      dates.push(...(funds.sharedProjects ?? []).map((p) => p.readAt));
      if (funds.paidInUsdm?.kind === 'amount')
        dates.push(funds.paidInUsdm.source.readAt);
    }
    const [{ oldest }] = await m.query<Array<{ oldest: string | null }>>(
      `SELECT min(recorded_on)::text AS oldest FROM entity_governance_actions WHERE entity_id=$1 AND network=$2`,
      [e.id, this.network()],
    );
    if (oldest) dates.push(oldest);
    if (ties) {
      const [{ oldest: proposalReadAt }] = await m.query<
        Array<{ oldest: string | null }>
      >(
        `SELECT min(c.record->'proposalList'->>'readAt') AS oldest FROM entity_proposals ep JOIN funding_cycles c ON c.group_slug=ep.proposal_source WHERE ep.entity_id=$1 AND ep.network=$2 AND EXISTS(SELECT 1 FROM jsonb_array_elements(COALESCE(c.record->'proposalList'->'rows','[]'::jsonb)) r WHERE r->>'id'=ep.proposal_id OR COALESCE(r->'detail'->'legacyIds','[]'::jsonb) ? ep.proposal_id)`,
        [e.id, this.network()],
      );
      if (proposalReadAt) dates.push(proposalReadAt);
    }
    const chain =
      governanceActions.totalItems > 0 ? await this.gateway.point() : null;
    if (chain) dates.push(chain.updatedAt);
    const stale =
      dates.some(
        (date) =>
          read_at.getTime() - new Date(date).getTime() > EDITORIAL_MAX_AGE_MS,
      ) ||
      (chain !== null &&
        actionFreshness(
          { updated_at: chain.updatedAt, epoch: chain.epoch },
          chainEpoch,
        ).stale !== false);
    let figures: EntityProfile['funds'];
    if (funds?.kind === 'figures') {
      const { awards: _awards, ...rest } = funds;
      figures = rest;
    }
    const rawLogo = get<unknown>('logo');
    const parsedLogo = rawLogo
      ? publicEntityLogoSchema.safeParse(rawLogo.value)
      : null;
    if (parsedLogo && !parsedLogo.success)
      this.logger.warn(`Published logo of ${e.slug} is invalid; hidden`);
    return {
      id: e.id,
      slug: e.slug,
      identity: {
        name,
        kind: {
          value: e.kind,
          source: e.kind_source,
          recordedOn: e.kind_recorded_on.toISOString(),
        },
        status: {
          value: e.status,
          source: 'public_record',
          recordedOn: e.status_recorded_on.toISOString(),
        },
        description: get<string>('description'),
        logo:
          rawLogo && parsedLogo?.success
            ? { ...rawLogo, value: parsedLogo.data }
            : null,
        links: details
          .filter((d) =>
            ['website', 'x', 'github', 'cardano_forum'].includes(d.field),
          )
          .map((d) => ({
            kind: d.field,
            value: d.value as string,
            source: d.source,
            recordedOn: d.recorded_on,
          })),
      },
      governanceActions,
      ...(ties ? { ties } : {}),
      ...(figures
        ? { funds: figures, allFunds: funds ?? undefined, chainEpoch }
        : {}),
      linkedWallets: await readPublicLinks(
        m,
        e.id,
        this.network(),
        this.gateway,
      ),
      alsoOn1694: { groups, dreps },
      catalystGroup: catalystGroupsFor(e.slug)[0]?.slug ?? null,
      hasCatalystProposals: hasCatalystProposals(e.slug),
      readAt: new Date(
        Math.min(...dates.map((d) => new Date(d).getTime())),
      ).toISOString(),
      stale,
    };
  }

  async actions(slug: string, q: EntityPageQuery) {
    return this.db.transaction('REPEATABLE READ', async (m) => {
      const e = await this.resolve(m, slug);
      return e.slug !== slug
        ? { slug: e.slug, redirected: true }
        : this.actionPage(m, e.id, q, await this.governance.getChainEpoch());
    });
  }

  async proposals(slug: string, q: EntityPageQuery) {
    const found = await this.db.transaction('REPEATABLE READ', async (m) => {
      const e = await this.resolve(m, slug);
      if (e.slug !== slug) return { slug: e.slug, redirected: true };
      if ((await this.groups(m, e.id)).length)
        throw new NotFoundException('Proposals are on the group page');
      return this.proposalTies(m, e.id, q);
    });
    return 'redirected' in found ? found : this.proposalPage(found, q);
  }

  async record(slug: string, q: EntityPageQuery) {
    return this.db.transaction('REPEATABLE READ', async (m) => {
      const e = await this.resolve(m, slug);
      if (e.slug !== slug) return { slug: e.slug, redirected: true };
      const [row] = await m.query<
        Array<{ total: string; data: PublicEntityRecord[] }>
      >(ENTITY_RECORD_SQL, [
        e.id,
        [...publicEntityChanges],
        q.pageSize,
        (q.page - 1) * q.pageSize,
      ]);
      return entityPage(row.data, Number(row.total), q);
    });
  }
}
