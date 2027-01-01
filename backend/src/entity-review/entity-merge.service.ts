import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import { EntityMessages } from '../entity-messages/entity-messages';
import { EntityRecordsRepository } from '../entity-registry/entity-records.repository';
import {
  actionSummary,
  iso,
  publicLinks,
  readActionDisplayOrUnknown,
  readPublicLinkRows,
  type ActionDisplay,
  type PublicLinkRow,
} from '../entity-wallet-links/entity-wallet-links.public';
import { GatewayActions } from '../governance/gateway-actions';
import type { Reviewer } from './entity-review.contract';
import type { ReviewManager, ReviewTiedAction } from './entity-lookup.contract';
import { MANAGERS_SQL, TIED_ACTIONS_SQL } from './entity-lookup.sql';
import {
  MERGE_REASON,
  type MergeBlocker,
  type MergeComparison,
  type MergedEntities,
  type MergeEntry,
  type MergeProposal,
} from './entity-merge.contract';
import {
  MERGE_BLOCKERS_SQL,
  MERGE_END_DUPLICATE_MANAGERS_SQL,
  MERGE_ENTRY_SQL,
  MERGE_GROUPS_SQL,
  MERGE_MOVES_SQL,
  MERGE_NETWORK_SQL,
  MERGE_PROPOSALS_SQL,
  MERGE_RECOUNT_SQL,
  MERGE_SUPERSEDE_CHANGES_SQL,
  MERGE_TIES_SQL,
} from './entity-merge.sql';
import { reviewEntity, type StoredReviewEntity } from './review-entity';

type Db = Pick<EntityManager, 'query'>;
type Head = {
  entity: StoredReviewEntity;
  status: MergeEntry['status'];
  merged: boolean;
  createdAt: Date;
  createdBy: MergeEntry['created']['by'];
  createdChange: string;
};
type BlockerRow = {
  kind: MergeBlocker['kind'];
  network: Extract<MergeBlocker, { network: string }>['network'] | null;
  actionRef: string | null;
  claimIds: [string, string] | null;
  work: string | null;
};

/** Both slugs as stored; 404 for an unknown one, 422 for one entry twice, 409 once either was merged. */
async function pair(m: Db, slug: string, other: string) {
  const heads: Head[] = [];
  for (const s of [slug, other]) {
    const [head] = await m.query<Head[]>(MERGE_ENTRY_SQL, [s]);
    if (!head) throw new NotFoundException();
    heads.push(head);
  }
  if (heads[0].entity.id === heads[1].entity.id)
    throw new UnprocessableEntityException(
      'An entry cannot be merged into itself.',
    );
  if (heads.some((head) => head.merged))
    throw new ConflictException('This entry was already merged.');
  return heads as [Head, Head];
}

async function blockers(m: Db, a: string, b: string): Promise<MergeBlocker[]> {
  const rows = await m.query<BlockerRow[]>(MERGE_BLOCKERS_SQL, [a, b]);
  return rows.map((row) => {
    if (row.kind === 'claims')
      return { kind: row.kind, claimIds: row.claimIds };
    if (row.kind === 'work_requests')
      return { kind: row.kind, network: row.network, work: row.work };
    return { kind: row.kind, network: row.network, actionRef: row.actionRef };
  });
}

/** Claimed beats unclaimed; otherwise the entry with the older first Record entry stays. */
function proposedToStay([a, b]: [Head, Head]) {
  const claimed = (h: Head) => h.entity.managers > 0;
  if (claimed(a) !== claimed(b)) return claimed(a) ? a : b;
  const order = a.createdAt.getTime() - b.createdAt.getTime();
  if (order !== 0) return order < 0 ? a : b;
  return a.entity.id < b.entity.id ? a : b;
}

type UntitledEntry = Omit<MergeEntry, 'actions' | 'linksInForce'> & {
  actions: Omit<ReviewTiedAction, 'id' | 'title'>[];
  links: PublicLinkRow[];
};

function titled(
  { actions, links, ...entry }: UntitledEntry,
  titles: ActionDisplay,
): MergeEntry {
  return {
    ...entry,
    actions: actions.map((row) => ({
      ...actionSummary({ ref: row.ref, title: titles.title(row.ref) }),
      basis: row.basis,
      recordedOn: row.recordedOn,
    })),
    linksInForce: publicLinks(links, titles),
  };
}

/** Spec 18 section 6.1 and decision 11: two entries of one organisation become one. */
@Injectable()
export class EntityMergeService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly gateway: GatewayActions,
  ) {}

  /** `Review: Merge entries`: both entries in one snapshot, side by side. */
  async compare(
    reviewer: Reviewer,
    slug: string,
    other: string,
  ): Promise<MergeComparison> {
    const read = await this.db.transaction('REPEATABLE READ', async (m) => {
      const heads = await pair(m, slug, other);
      return {
        heads,
        entries: [
          await this.entry(m, heads[0], reviewer.network),
          await this.entry(m, heads[1], reviewer.network),
        ],
        blockers: await blockers(m, heads[0].entity.id, heads[1].entity.id),
      };
    });
    const titles = await readActionDisplayOrUnknown(
      this.gateway,
      read.entries.flatMap((entry) => [
        ...entry.actions.map((row) => row.ref),
        ...entry.links.map((row) => row.ref),
      ]),
    );
    return {
      entries: [
        titled(read.entries[0], titles),
        titled(read.entries[1], titles),
      ],
      proposedToStay: proposedToStay(read.heads).entity.slug,
      blockers: read.blockers,
    };
  }

  private async entry(
    m: EntityManager,
    head: Head,
    network: Reviewer['network'],
  ): Promise<UntitledEntry> {
    const id = head.entity.id;
    const managers = await m.query<
      (Omit<ReviewManager, 'approvedAt'> & { approvedAt: Date })[]
    >(MANAGERS_SQL, [id]);
    const actions = await m.query<Omit<ReviewTiedAction, 'id' | 'title'>[]>(
      TIED_ACTIONS_SQL,
      [id, network],
    );
    return {
      entity: reviewEntity(head.entity),
      status: head.status,
      created: {
        at: head.createdAt.toISOString(),
        by: head.createdBy,
        change: head.createdChange,
      },
      managers: managers.map((row) => ({
        ...row,
        approvedAt: iso(row.approvedAt),
      })),
      actions,
      proposals: await m.query<MergeProposal[]>(MERGE_PROPOSALS_SQL, [
        id,
        network,
      ]),
      groups: await m.query<{ slug: string; name: string }[]>(
        MERGE_GROUPS_SQL,
        [id],
      ),
      links: await readPublicLinkRows(m, id, network),
    };
  }

  /**
   * `:slug` goes into `into`, in one transaction that locks both entries in id order: the
   * redirect, every move, both counts, the Record entry, the messages and the audit row.
   */
  async merge(
    reviewer: Reviewer,
    slug: string,
    into: string,
  ): Promise<MergedEntities> {
    return this.db.transaction(async (m) => {
      await m.query(
        'SELECT id FROM entities WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE',
        [(await pair(m, slug, into)).map((head) => head.entity.id)],
      );
      // Read again under the locks: a concurrent merge of either entry has committed by now.
      const [goes, stays] = (await pair(m, slug, into)).map((h) => h.entity);
      const blocking = await blockers(m, goes.id, stays.id);
      if (blocking.length)
        throw new ConflictException({
          statusCode: 409,
          error: 'Conflict',
          message: 'Settle these before the entries can be merged.',
          blockers: blocking,
        });
      const record = await new EntityRecordsRepository(m).appendTemplate(
        stays.id,
        { key: 'merged', params: { entry: goes.name } },
      );
      const [{ mergedAt }] = await m.query<{ mergedAt: Date }[]>(
        `INSERT INTO entity_merges(entity_id,into_entity_id,record_id) VALUES($1,$2,$3)
        RETURNING merged_at AS "mergedAt"`,
        [goes.id, stays.id, record.id],
      );
      const ids = [goes.id, stays.id];
      for (const sql of [...MERGE_TIES_SQL, ...MERGE_NETWORK_SQL])
        await m.query(sql, ids);
      const endedClaims = await m.query<{ id: string }[]>(
        MERGE_END_DUPLICATE_MANAGERS_SQL,
        [...ids, `Merged: this account already manages ${stays.name}`],
      );
      const supersededChanges = await m.query<{ id: string }[]>(
        MERGE_SUPERSEDE_CHANGES_SQL,
        ids,
      );
      for (const sql of MERGE_MOVES_SQL) await m.query(sql, ids);
      await m.query(MERGE_RECOUNT_SQL, [ids]);
      await EntityMessages.queue(
        m,
        'merged',
        await EntityMessages.managers(m, [stays.id]),
        {
          source: goes.name,
          target: stays.name,
          date: await EntityMessages.today(m),
        },
      );
      await m.query(
        `INSERT INTO entity_review_audit(entity_id,network,reviewer_stake_address,decision,reason,details,record_id)
        VALUES($1,$2,$3,'merged',$4,$5::jsonb,$6)`,
        [
          stays.id,
          reviewer.network,
          reviewer.stakeKey,
          MERGE_REASON,
          JSON.stringify({
            mergedEntityId: goes.id,
            mergedSlug: goes.slug,
            endedClaimIds: endedClaims.map((row) => row.id),
            supersededChangeIds: supersededChanges.map((row) => row.id),
          }),
          record.id,
        ],
      );
      const named = (e: typeof goes) => ({
        id: e.id,
        slug: e.slug,
        name: e.name,
      });
      return {
        merged: named(goes),
        into: named(stays),
        mergedAt: mergedAt.toISOString(),
        recordId: record.id,
      };
    });
  }
}
