import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { proposalListRowSchema } from '../actions-proposals/proposal-list.contract';
import {
  actionStatus,
  GatewayActions,
  mapBounded,
} from '../governance/gateway-actions';
import { GovernanceService } from '../governance/governance.service';
import { indexedAction } from '../governance-actions/action-record';
import { actionTreasury } from '../governance-actions/governance-action-funding';
import { publicActionType } from '../governance-actions/governance-actions.schemas';
import {
  readTreasuryRecord,
  type TreasuryRecord,
} from '../treasury-contracts/treasury-record.reader';
import { hasCatalystProposals } from './catalyst-groups';
import { CatalystProposalsService } from './catalyst-proposals.service';
import {
  byNewestDate,
  catalystAwards,
  GROUP_SOURCES,
  inSourceOrder,
  roundAward,
  sourceSummary,
  treasuryAward,
  type Round,
  type SourceRead,
} from './entity-awards';
import type {
  AwardSource,
  AwardSourceSummary,
  EntityAward,
  EntityAwards,
} from './entity-awards.contract';
import {
  AWARD_ACTION_ROUNDS_SQL,
  AWARD_ACTION_TIES_SQL,
  AWARD_PROPOSAL_TIES_SQL,
} from './entity-awards.sql';
import { readOwners } from './entity-funds.service';
import { entityNetwork, type EntityNetwork } from './entity-network';
import { CATALYST_AWARD, TREASURY_AWARD } from './entity-registry.schema';
import type { EntityRedirect } from './entity-profile.contract';

type ActionTie = { action_ref: string; role: 'recipient' | 'administrator' };
type ProposalTie = {
  source: string;
  id: string;
  shared: boolean;
  /** Someone sent it to a budget process, so it is known although no round stores it. */
  submitted: boolean;
  matches: Array<{
    row: { id: string; title?: string; action?: { id: string } | null };
    cycle: string;
    label: string;
    readAt: string;
  }>;
};

/** An award as a work link names it (#886). */
export type AwardName = { awardSource: string; awardId: string };
export type AwardKey = Pick<EntityAward, 'source' | 'id'>;
type AwardNames = {
  /** The award a work link names. */
  named: (link: AwardName) => AwardKey | null;
  /** How a work link names an award that the entity holds, or null when it holds no such award. */
  nameOf: (award: AwardKey) => AwardName | null;
};
export type FoundEntity = {
  id: string;
  slug: string;
  /** Set for an entity that is itself a funding group. */
  groups: Array<{ slug: string; name: string }>;
};

/** The entity behind an address, which is another one's after a merge. */
export async function findEntity(
  db: Pick<DataSource, 'query'>,
  slug: string,
): Promise<FoundEntity> {
  const [entity] = await db.query<FoundEntity[]>(
    `SELECT e.id,e.slug,COALESCE((SELECT jsonb_agg(jsonb_build_object('slug',g.slug,'name',g.record->>'name') ORDER BY g.slug)
        FROM entity_groups eg JOIN funding_groups g ON g.slug=eg.group_slug WHERE eg.entity_id=e.id),'[]'::jsonb) AS groups
      FROM entities e WHERE e.id=entity_by_slug($1)`,
    [slug],
  );
  if (!entity) throw new NotFoundException('Unknown entity');
  return entity;
}

/** Everything an entity has been funded for, whoever paid (#887). */
@Injectable()
export class EntityAwardsService {
  private readonly logger = new Logger(EntityAwardsService.name);

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly config: ConfigService,
    private readonly governance: GovernanceService,
    private readonly gateway: GatewayActions,
    private readonly catalyst: CatalystProposalsService,
  ) {}

  async read(slug: string): Promise<EntityAwards | EntityRedirect> {
    const entity = await findEntity(this.db, slug);
    if (entity.slug !== slug) return { slug: entity.slug, redirected: true };
    if (entity.groups.length)
      return {
        kind: 'on group page',
        groups: entity.groups.map((group) => group.slug),
      };
    const { awards, sources } = await this.awardsOf(entity);
    return { kind: 'awards', awards, sources };
  }

  private ties(entityId: string) {
    const args = [entityId, entityNetwork(this.config)];
    return Promise.all([
      this.db.query<ActionTie[]>(AWARD_ACTION_TIES_SQL, args),
      this.db.query<ProposalTie[]>(AWARD_PROPOSAL_TIES_SQL, args),
    ]);
  }

  /** What an entity's awards and work links call each other, without reading the awards. */
  async namesOf(entityId: string): Promise<AwardNames> {
    return awardNames(...(await this.ties(entityId)));
  }

  /** The awards of an entity that is no funding group, and which of them a work link names. */
  async awardsOf({
    id,
    slug,
  }: Pick<FoundEntity, 'id' | 'slug'>): Promise<
    { awards: EntityAward[]; sources: AwardSourceSummary[] } & AwardNames
  > {
    const network = entityNetwork(this.config);
    const [actions, proposals] = await this.ties(id);
    // A reviewer types the group of a tie, so a misspelt one must not hide an award quietly.
    const unlisted = proposals.flatMap(({ source }) =>
      Object.hasOwn(GROUP_SOURCES, source) ? [] : [source],
    );
    if (unlisted.length)
      this.logger.warn(
        `Awards of ${slug} leave out ties to unknown groups: ${[...new Set(unlisted)].join(', ')}`,
      );
    const reads = await Promise.all([
      this.attempt(slug, 'cardano-treasury', () =>
        this.treasury(id, network, actions, proposals),
      ),
      ...Object.entries(GROUP_SOURCES).map(([group, source]) =>
        this.attempt(slug, source, () =>
          roundAwards(
            group,
            source,
            proposals.filter((tie) => tie.source === group),
          ),
        ),
      ),
      ...(hasCatalystProposals(slug)
        ? [
            this.attempt(slug, 'project-catalyst', async () => {
              const { rows, readAt } = await this.catalyst.readRows(slug);
              const awards = catalystAwards(rows);
              return awards.length
                ? { source: 'project-catalyst' as const, readAt, awards }
                : null;
            }),
          ]
        : []),
    ]);
    const listed = reads.filter((read) => read !== null).sort(inSourceOrder);
    return {
      awards: listed
        .flatMap((read) => ('awards' in read ? read.awards : []))
        .sort(byNewestDate),
      sources: listed.map((read) =>
        'awards' in read ? sourceSummary(read) : read,
      ),
      ...awardNames(actions, proposals),
    };
  }

  /** What the treasury contracts paid on from these withdrawals. */
  protected payments(refs: string[]): Promise<TreasuryRecord> | null {
    return readTreasuryRecord(this.db, refs);
  }

  /** A source that cannot be read is named, and the others still answer. */
  protected async attempt(
    slug: string,
    source: AwardSource,
    read: () => SourceRead | null | Promise<SourceRead | null>,
  ): Promise<
    | SourceRead
    | null
    | Extract<AwardSourceSummary, { availability: 'unavailable' }>
  > {
    try {
      return await read();
    } catch (error) {
      this.logger.warn(
        `Awards from ${source} unavailable for ${slug}: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      return { source, availability: 'unavailable' };
    }
  }

  /**
   * Enacted withdrawals the entity received, tied to it directly or through the budget proposal
   * that asked for them. Each counts once, and one it only administers is not its own.
   */
  private async treasury(
    entityId: string,
    network: EntityNetwork,
    actions: ActionTie[],
    proposals: ProposalTie[],
  ): Promise<SourceRead | null> {
    const administered = new Set(
      actions.flatMap((t) => (t.role === 'administrator' ? t.action_ref : [])),
    );
    const budgetTitles = new Map(
      proposals.flatMap(({ matches }) =>
        matches.flatMap(({ row }) =>
          row.action ? [[row.action.id, row.title ?? null] as const] : [],
        ),
      ),
    );
    const refs = [
      ...new Set([...actions.map((t) => t.action_ref), ...budgetTitles.keys()]),
    ].filter((ref) => !administered.has(ref));
    if (!refs.length) return null;

    const [found, chainEpoch, point] = await Promise.all([
      this.gateway.byIds(refs),
      this.governance.getChainEpoch(),
      this.gateway.point(),
    ]);
    const unknown = refs.filter((ref) => !found.has(ref));
    if (unknown.length)
      throw new Error(`the chain does not have ${unknown.join(', ')}`);
    const enacted = refs.filter((ref) => {
      const action = found.get(ref);
      return (
        publicActionType.get(action.governance_type) ===
          'treasury-withdrawal' &&
        actionStatus(action, chainEpoch) === 'enacted'
      );
    });
    if (!enacted.length) return null;

    const [rounds, owners, record, records] = await Promise.all([
      this.db.query<
        Array<{
          action_id: string;
          group: string;
          cycle: string;
          label: string;
        }>
      >(AWARD_ACTION_ROUNDS_SQL, [enacted]),
      readOwners(this.db, network, enacted),
      // The treasury contracts are read on Mainnet only.
      network === 'mainnet' ? this.payments(enacted) : null,
      mapBounded(enacted, (ref) =>
        indexedAction(
          this.gateway,
          { action: found.get(ref), ...point },
          chainEpoch,
        ),
      ),
    ]);
    const roundOf = new Map(
      rounds.map(({ action_id, group, cycle, label }): [string, Round] => [
        action_id,
        { label, page: { group, cycle } },
      ]),
    );
    return {
      source: 'cardano-treasury',
      readAt: point.updatedAt,
      awards: enacted.map((ref, i) =>
        treasuryAward(
          ref,
          records[i],
          actionTreasury(records[i], record),
          roundOf.get(ref) ?? null,
          budgetTitles.get(ref) ?? null,
          owners.get(ref) !== entityId,
        ),
      ),
    };
  }
}

/**
 * The award behind a link. A link can name a budget proposal that the treasury paid, or a
 * proposal by an ID it had before. Null for a group that has no source.
 */
function namedAward(
  { awardSource, awardId }: AwardName,
  proposals: ProposalTie[],
): AwardKey | null {
  if (awardSource === TREASURY_AWARD)
    return { source: 'cardano-treasury', id: awardId };
  if (awardSource === CATALYST_AWARD)
    return { source: 'project-catalyst', id: awardId };
  if (!Object.hasOwn(GROUP_SOURCES, awardSource)) return null;
  const row = proposals.find(
    ({ source, id }) => source === awardSource && id === awardId,
  )?.matches[0]?.row;
  return row?.action
    ? { source: 'cardano-treasury', id: row.action.id }
    : { source: GROUP_SOURCES[awardSource], id: row?.id ?? awardId };
}

export const sameAward = (a: AwardKey | null, b: AwardKey | null) =>
  a !== null && b !== null && a.source === b.source && a.id === b.id;

function awardNames(
  actions: ActionTie[],
  proposals: ProposalTie[],
): AwardNames {
  const named = (link: AwardName) => namedAward(link, proposals);
  return {
    named,
    nameOf: (award) => {
      if (award.source === 'project-catalyst')
        return { awardSource: CATALYST_AWARD, awardId: award.id };
      if (
        award.source === 'cardano-treasury' &&
        actions.some((t) => t.role === 'recipient' && t.action_ref === award.id)
      )
        return { awardSource: TREASURY_AWARD, awardId: award.id };
      return (
        proposals
          .map(({ source, id }) => ({ awardSource: source, awardId: id }))
          .find((name) => sameAward(named(name), award)) ?? null
      );
    },
  };
}

/** The awards in one group's own rounds. A row that carries an action is a treasury withdrawal. */
function roundAwards(
  group: string,
  source: AwardSource,
  ties: ProposalTie[],
): SourceRead | null {
  const found = ties.flatMap(({ id, shared, submitted, matches }) => {
    // Asked for in a budget process, and in no round: it was not funded.
    if (!matches.length && submitted) return [];
    if (matches.length !== 1)
      throw new Error(`the record ${id} is missing or ambiguous`);
    const [{ row, cycle, label, readAt }] = matches;
    if (row.action) return [];
    const award = roundAward(
      source,
      proposalListRowSchema.parse(row),
      { label, page: { group, cycle } },
      shared,
    );
    return award ? [{ award, readAt }] : [];
  });
  if (!found.length) return null;
  return {
    source,
    readAt: found.map(({ readAt }) => readAt).sort()[0],
    awards: found.map(({ award }) => award),
  };
}
