import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { proposalListRowSchema } from '../actions-proposals/proposal-list.contract';
import {
  actionStatus,
  GatewayActions,
  mapBounded,
  type GatewayAction,
} from '../governance/gateway-actions';
import { GovernanceService } from '../governance/governance.service';
import { indexedAction } from '../governance-actions/action-record';
import { actionTreasury } from '../governance-actions/governance-action-funding';
import type { IndexedAction } from '../governance-actions/governance-action-record.sql';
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
import {
  AWARD_SOURCES,
  type AwardSource,
  type AwardSourceSummary,
  type AwardsSummary,
  type EntityAward,
  type EntityAwards,
} from './entity-awards.contract';
import {
  AWARD_ACTION_ROUNDS_SQL,
  AWARD_ACTION_TIES_SQL,
  AWARD_PROPOSAL_TIES_SQL,
} from './entity-awards.sql';
import { groupByEntity, readOwners } from './entity-funds.service';
import { entityNetwork, type EntityNetwork } from './entity-network';
import { CATALYST_AWARD, TREASURY_AWARD } from './entity-registry.schema';
import type { EntityRedirect } from './entity-profile.contract';

type ActionTie = {
  entity_id: string;
  action_ref: string;
  role: 'recipient' | 'administrator';
};
type ProposalTie = {
  entity_id: string;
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

type SourceReader = {
  source: AwardSource;
  read: () => SourceRead | null | Promise<SourceRead | null>;
};
/** What was read of one entity's awards. */
export type AwardReads = {
  /** One for each source that funded it. */
  reads: SourceRead[];
  /** The day each withdrawal it runs for others was enacted. */
  administered: string[];
  /** Sources that could not be read for it. */
  unavailable: AwardSource[];
};

/** An action that is not enacted yet is looked up again after this long. */
const PENDING_TTL_MS = 5 * 60_000;

/** Everything an entity has been funded for, whoever paid (#887). */
@Injectable()
export class EntityAwardsService {
  private readonly logger = new Logger(EntityAwardsService.name);
  /** The day each withdrawal was enacted, which is final; null while an action is no such withdrawal. */
  private readonly enactedOn = new Map<
    string,
    { at: number; day: string | null }
  >();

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

  private ties(entityIds: string[]) {
    const args = [entityIds, entityNetwork(this.config)];
    return Promise.all([
      this.db.query<ActionTie[]>(AWARD_ACTION_TIES_SQL, args),
      this.db.query<ProposalTie[]>(AWARD_PROPOSAL_TIES_SQL, args),
    ]);
  }

  /** What an entity's awards and work links call each other, without reading the awards. */
  async namesOf(entityId: string): Promise<AwardNames> {
    return awardNames(...(await this.ties([entityId])));
  }

  /**
   * How to read each source for these entities. A source is read once for all of them, when the
   * first entity asks for it, and throws only for an entity that it cannot answer for.
   */
  private async sourcesOf(
    entities: readonly Pick<FoundEntity, 'id' | 'slug'>[],
    withPayments: boolean,
  ) {
    const network = entityNetwork(this.config);
    const [actions, proposals] = await this.ties(entities.map(({ id }) => id));
    const actionsOf = groupByEntity(actions);
    const proposalsOf = groupByEntity(proposals);
    const tied = entities.map(({ id, slug }) => ({
      id,
      slug,
      actions: actionsOf.get(id) ?? [],
      proposals: proposalsOf.get(id) ?? [],
    }));
    const treasury = once(() => this.treasury(tied, network, withPayments));
    const catalyst = once(() =>
      this.catalyst.known(entities.map(({ slug }) => slug)),
    );
    return tied.map(({ id, slug, actions, proposals }) => {
      // A reviewer types the group of a tie, so a misspelt one must not hide an award quietly.
      const unlisted = proposals.flatMap(({ source }) =>
        Object.hasOwn(GROUP_SOURCES, source) ? [] : [source],
      );
      const reads: SourceReader[] = [
        {
          source: 'cardano-treasury',
          read: async () => (await treasury())(id),
        },
        ...Object.entries(GROUP_SOURCES).map(([group, source]) => ({
          source,
          read: () =>
            roundAwards(
              group,
              source,
              proposals.filter((tie) => tie.source === group),
            ),
        })),
      ];
      if (hasCatalystProposals(slug))
        reads.push({
          source: 'project-catalyst',
          read: async () => {
            const saved = (await catalyst()).get(slug);
            if (!saved) throw new Error('its proposals were never saved');
            const awards = catalystAwards(saved.rows);
            return awards.length
              ? { source: 'project-catalyst', readAt: saved.readAt, awards }
              : null;
          },
        });
      const leftOut = unlisted.length
        ? `Awards of ${slug} leave out ties to unknown groups: ${[...new Set(unlisted)].join(', ')}`
        : null;
      return { id, slug, actions, proposals, reads, leftOut };
    });
  }

  /** The awards of an entity that is no funding group, and which of them a work link names. */
  async awardsOf(
    entity: Pick<FoundEntity, 'id' | 'slug'>,
  ): Promise<
    { awards: EntityAward[]; sources: AwardSourceSummary[] } & AwardNames
  > {
    const [{ slug, actions, proposals, reads, leftOut }] = await this.sourcesOf(
      [entity],
      true,
    );
    if (leftOut) this.logger.warn(leftOut);
    const answers = await Promise.all(
      reads.map(({ source, read }) => this.attempt(slug, source, read)),
    );
    const listed = answers.filter((read) => read !== null).sort(inSourceOrder);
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

  /**
   * The awards of many entities, by entity ID, and the enacted withdrawals each one administers.
   * The rules are those of `awardsOf`, and the number of queries does not grow with the entities.
   * What the treasury contracts paid on is left out.
   */
  async ofMany(
    entities: readonly Pick<FoundEntity, 'id' | 'slug'>[],
  ): Promise<Map<string, AwardReads>> {
    if (!entities.length) return new Map();
    const tied = await this.sourcesOf(entities, false);
    const failures = tied.flatMap(({ leftOut }) => leftOut ?? []);
    const now = Date.now();
    let chainAnswered = true;
    const administered = new Map(
      tied.map(({ id, actions }) => [id, administeredActions(actions)]),
    );
    try {
      await this.readEnacted(
        [...new Set([...administered.values()].flatMap((refs) => [...refs]))],
        now,
      );
    } catch (error) {
      chainAnswered = false;
      failures.push(`administered withdrawals: ${messageOf(error)}`);
    }
    const found = await Promise.all(
      tied.map(async ({ id, slug, reads }) => {
        const result: AwardReads = {
          reads: [],
          administered: [],
          unavailable: [],
        };
        const answers = await Promise.allSettled(
          reads.map(async ({ read }) => read()),
        );
        answers.forEach((answer, i) => {
          if (answer.status === 'fulfilled') {
            if (answer.value) result.reads.push(answer.value);
            return;
          }
          result.unavailable.push(reads[i].source);
          failures.push(
            `${reads[i].source} for ${slug}: ${messageOf(answer.reason)}`,
          );
        });
        const refs = [...administered.get(id)];
        const unknown = refs.filter((ref) => !this.isKnown(ref, now));
        if (!unknown.length)
          result.administered = refs.flatMap(
            (ref) => this.enactedOn.get(ref).day ?? [],
          );
        else {
          if (!result.unavailable.includes('cardano-treasury'))
            result.unavailable.unshift('cardano-treasury');
          if (chainAnswered)
            failures.push(
              `cardano-treasury for ${slug}: the chain does not have ${unknown.join(', ')}`,
            );
        }
        return [id, result] as const;
      }),
    );
    if (failures.length)
      this.logger.warn(
        `Awards of the network are incomplete (${failures.length}), first ${failures[0]}`,
      );
    return new Map(found);
  }

  /**
   * The awards of many entities in short, by entity ID. The number of reads does not grow with
   * the entities, and the rules are those of `awardsOf`, so a row and a profile agree.
   */
  async summaries(
    entities: readonly Pick<FoundEntity, 'id' | 'slug'>[],
  ): Promise<Map<string, AwardsSummary>> {
    if (!entities.length) return new Map();
    const [[actions, proposals], catalyst] = await Promise.all([
      this.ties(entities.map(({ id }) => id)),
      this.catalyst.known(entities.map(({ slug }) => slug)),
    ]);
    const actionsOf = groupByEntity(actions);
    const proposalsOf = groupByEntity(proposals);
    const tied = entities.map(({ id, slug }) => {
      const own = proposalsOf.get(id) ?? [];
      const { refs } = receivedActions(actionsOf.get(id) ?? [], own);
      return { id, slug, proposals: own, refs };
    });
    const failures: string[] = [];
    const now = Date.now();
    let chainAnswered = true;
    try {
      await this.readEnacted(
        [...new Set(tied.flatMap(({ refs }) => refs))],
        now,
      );
    } catch (error) {
      chainAnswered = false;
      failures.push(`cardano-treasury: ${messageOf(error)}`);
    }

    const summaries = tied.map(({ id, slug, proposals, refs }) => {
      const dates = new Map<AwardSource, Array<string | null>>();
      const unavailable: AwardSource[] = [];
      const add = (source: AwardSource, read: () => Array<string | null>) => {
        try {
          const found = read();
          if (found.length) dates.set(source, found);
        } catch (error) {
          unavailable.push(source);
          failures.push(`${source} for ${slug}: ${messageOf(error)}`);
        }
      };
      const unknown = refs.filter((ref) => !this.isKnown(ref, now));
      if (unknown.length) {
        unavailable.push('cardano-treasury');
        if (chainAnswered)
          failures.push(
            `cardano-treasury for ${slug}: the chain does not have ${unknown.join(', ')}`,
          );
      } else
        add('cardano-treasury', () =>
          refs.flatMap((ref) => this.enactedOn.get(ref).day ?? []),
        );
      for (const [group, source] of Object.entries(GROUP_SOURCES))
        add(source, () => {
          const ties = proposals.filter((tie) => tie.source === group);
          const awards = roundAwards(group, source, ties)?.awards ?? [];
          return awards.map(({ date }) => date);
        });
      // Null until the queue has saved them once.
      if (catalyst.get(slug) === null) unavailable.push('project-catalyst');
      else
        add('project-catalyst', () =>
          catalystAwards(catalyst.get(slug)?.rows ?? []).map(
            ({ date }) => date,
          ),
        );
      const all = [...dates.values()].flat();
      return [
        id,
        {
          sources: AWARD_SOURCES.filter((source) => dates.has(source)),
          count: all.length,
          lastAwardDate:
            all
              .filter((date) => date !== null)
              .sort()
              .at(-1) ?? null,
          unavailable,
        },
      ] as const;
    });
    if (failures.length)
      this.logger.warn(
        `Directory awards are incomplete (${failures.length}), first ${failures[0]}`,
      );
    return new Map(summaries);
  }

  /** Whether `enactedOn` still answers for an action: a day is final, and a null only lasts a while. */
  private isKnown(ref: string, now: number): boolean {
    const known = this.enactedOn.get(ref);
    return !!known && (!!known.day || now - known.at < PENDING_TTL_MS);
  }

  /** Looks up the actions `enactedOn` cannot answer for. One the chain does not have stays absent. */
  private async readEnacted(refs: string[], now: number) {
    const due = refs.filter((ref) => !this.isKnown(ref, now));
    if (!due.length) return;
    const [found, chainEpoch] = await Promise.all([
      this.gateway.byIds(due),
      this.governance.getChainEpoch(),
    ]);
    const enacted = due.filter(
      (ref) =>
        found.has(ref) && isEnactedWithdrawal(found.get(ref), chainEpoch),
    );
    const bounds = await this.gateway.epochBounds([
      ...new Set(enacted.map((ref) => found.get(ref).enacted_epoch)),
    ]);
    const received = new Set(enacted);
    for (const ref of due) {
      if (!found.has(ref)) continue;
      const start = bounds.get(found.get(ref).enacted_epoch)?.start;
      if (received.has(ref) && !start)
        throw new Error('the dates of epochs are unknown');
      this.enactedOn.set(ref, {
        at: now,
        day: received.has(ref) ? start.slice(0, 10) : null,
      });
    }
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
        `Awards from ${source} unavailable for ${slug}: ${messageOf(error)}`,
      );
      return { source, availability: 'unavailable' };
    }
  }

  /**
   * Enacted withdrawals each entity received, tied to it directly or through the budget proposal
   * that asked for them. Each counts once, and one it only administers is not its own.
   */
  private async treasury(
    entities: readonly {
      id: string;
      actions: ActionTie[];
      proposals: ProposalTie[];
    }[],
    network: EntityNetwork,
    withPayments: boolean,
  ): Promise<(entityId: string) => SourceRead | null> {
    const tied = new Map(
      entities.map(({ id, actions, proposals }) => [
        id,
        receivedActions(actions, proposals),
      ]),
    );
    const all = [...new Set([...tied.values()].flatMap(({ refs }) => refs))];
    if (!all.length) return () => null;

    const [found, chainEpoch, point] = await Promise.all([
      this.gateway.byIds(all),
      this.governance.getChainEpoch(),
      this.gateway.point(),
    ]);
    const enacted = all.filter(
      (ref) =>
        found.has(ref) && isEnactedWithdrawal(found.get(ref), chainEpoch),
    );
    const recordOf = new Map<string, IndexedAction>();
    const unreadable = new Map<string, unknown>();
    const [rounds, owners, record] = enacted.length
      ? await Promise.all([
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
          withPayments && network === 'mainnet' ? this.payments(enacted) : null,
          mapBounded(enacted, async (ref) => {
            try {
              const match = { action: found.get(ref), ...point };
              recordOf.set(
                ref,
                await indexedAction(this.gateway, match, chainEpoch),
              );
            } catch (error) {
              unreadable.set(ref, error);
            }
          }),
        ])
      : [[], new Map<string, string>(), null];
    const roundOf = new Map(
      rounds.map(({ action_id, group, cycle, label }): [string, Round] => [
        action_id,
        { label, page: { group, cycle } },
      ]),
    );

    return (entityId) => {
      const { refs, budgetTitles } = tied.get(entityId);
      const unknown = refs.filter((ref) => !found.has(ref));
      if (unknown.length)
        throw new Error(`the chain does not have ${unknown.join(', ')}`);
      const failed = refs.find((ref) => unreadable.has(ref));
      if (failed)
        throw new Error(`${failed}: ${messageOf(unreadable.get(failed))}`);
      const awards = refs
        .filter((ref) => recordOf.has(ref))
        .map((ref) =>
          treasuryAward(
            ref,
            recordOf.get(ref),
            actionTreasury(recordOf.get(ref), record),
            roundOf.get(ref) ?? null,
            budgetTitles.get(ref) ?? null,
            owners.get(ref) !== entityId,
          ),
        );
      return awards.length
        ? { source: 'cardano-treasury', readAt: point.updatedAt, awards }
        : null;
    };
  }
}

const administeredActions = (actions: ActionTie[]) =>
  new Set(
    actions.flatMap((t) => (t.role === 'administrator' ? t.action_ref : [])),
  );

/** Runs `read` for the first caller, and gives the same answer to the others. */
function once<T>(read: () => Promise<T>): () => Promise<T> {
  let answer: Promise<T> | undefined;
  return () => (answer ??= read());
}

/**
 * The actions an entity may have received money from, tied to it directly or through a budget
 * proposal, whose title is kept. One it only administers is not its own.
 */
function receivedActions(actions: ActionTie[], proposals: ProposalTie[]) {
  const administered = administeredActions(actions);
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
  return { refs, budgetTitles };
}

const isEnactedWithdrawal = (
  action: GatewayAction,
  chainEpoch: number | null,
) =>
  publicActionType.get(action.governance_type) === 'treasury-withdrawal' &&
  actionStatus(action, chainEpoch) === 'enacted';

export const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : 'unknown error';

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
