import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { escapeLikePattern } from '../common/like-pattern';
import { entityPage } from '../entity-registry/entity-profile.contract';
import type { LinkMethod } from '../entity-wallet-links/entity-wallet-links.contract';
import {
  actionSummary,
  iso,
  readPublicLinks,
} from '../entity-wallet-links/entity-wallet-links.public';
import type { Reviewer } from './entity-review.contract';
import type {
  ReviewEndedLink,
  ReviewEntitiesPage,
  ReviewEntitiesQuery,
  ReviewEntityDetail,
  ReviewEntityRow,
  ReviewManager,
  ReviewTiedAction,
  ReviewUntiedAction,
} from './entity-lookup.contract';
import {
  ENDED_LINKS_SQL,
  MANAGERS_SQL,
  REVIEW_ENTITIES_SQL,
  REVIEW_ENTITY_HEAD_SQL,
  TIED_ACTIONS_SQL,
  UNTIED_ACTIONS_SQL,
} from './entity-lookup.sql';
import { reviewEntity, type StoredReviewEntity } from './review-entity';

type StoredRow = Omit<ReviewEntityRow, 'entity'> & {
  entity: StoredReviewEntity;
};
type EndedRow = {
  id: string;
  stakeAddress: string;
  ref: string;
  title: string | null;
  method: LinkMethod | null;
  provedAt: Date | null;
  state: ReviewEndedLink['state'];
  endedBy: ReviewEndedLink['endedBy'];
  endedAt: Date;
  reason: string | null;
};

/** Spec 18 section 6: a reviewer finds an entity and reads its links, managers and ties in one answer. */
@Injectable()
export class EntityLookupService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  async search(
    reviewer: Reviewer,
    query: ReviewEntitiesQuery,
  ): Promise<ReviewEntitiesPage> {
    const [{ total, data }] = await this.db.query<
      { total: number; data: StoredRow[] }[]
    >(REVIEW_ENTITIES_SQL, [
      reviewer.network,
      query.q ? `%${escapeLikePattern(query.q)}%` : '',
      query.pageSize,
      (query.page - 1) * query.pageSize,
    ]);
    return entityPage(
      data.map((row) => ({ ...row, entity: reviewEntity(row.entity) })),
      total,
      query,
    );
  }

  /** One snapshot, so the counts and the lists agree. */
  async read(reviewer: Reviewer, slug: string): Promise<ReviewEntityDetail> {
    return this.db.transaction('REPEATABLE READ', async (m) => {
      const [head] = await m.query<
        {
          entity: StoredReviewEntity;
          status: ReviewEntityDetail['status'];
          waiting: ReviewEntityDetail['waiting'];
        }[]
      >(REVIEW_ENTITY_HEAD_SQL, [slug, reviewer.network]);
      if (!head) throw new NotFoundException();
      const id = head.entity.id;
      const [linksInForce, ended, managers, actions, untiedActions] = [
        await readPublicLinks(m, id, reviewer.network),
        await m.query<EndedRow[]>(ENDED_LINKS_SQL, [id, reviewer.network]),
        await m.query<
          (Omit<ReviewManager, 'approvedAt'> & { approvedAt: Date })[]
        >(MANAGERS_SQL, [id]),
        await m.query<Omit<ReviewTiedAction, 'id'>[]>(TIED_ACTIONS_SQL, [
          id,
          reviewer.network,
        ]),
        await m.query<
          (Omit<ReviewUntiedAction, 'id' | 'untiedAt'> & { untiedAt: Date })[]
        >(UNTIED_ACTIONS_SQL, [id, reviewer.network]),
      ];
      return {
        entity: reviewEntity(head.entity),
        status: head.status,
        linksInForce,
        endedLinks: ended.map((row) => ({
          id: row.id,
          stakeAddress: row.stakeAddress,
          action: actionSummary(row),
          method: row.method,
          provedAt: iso(row.provedAt),
          state: row.state,
          endedBy: row.endedBy,
          endedAt: iso(row.endedAt),
          reason: row.reason,
        })),
        managers: managers.map((row) => ({
          ...row,
          approvedAt: iso(row.approvedAt),
        })),
        actions: actions.map((row) => ({
          ref: row.ref,
          id: actionSummary(row).id,
          title: row.title,
          basis: row.basis,
          recordedOn: row.recordedOn,
        })),
        untiedActions: untiedActions.map((row) => ({
          ...actionSummary(row),
          untiedAt: row.untiedAt.toISOString(),
          reason: row.reason,
        })),
        waiting: head.waiting,
      };
    });
  }
}
