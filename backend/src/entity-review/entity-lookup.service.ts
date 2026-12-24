import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { escapeLikePattern } from '../common/like-pattern';
import { entityPage } from '../entity-registry/entity-profile.contract';
import type { LinkMethod } from '../entity-wallet-links/entity-wallet-links.contract';
import {
  actionSummary,
  iso,
  publicLinks,
  readActionDisplayOrUnknown,
  readPublicLinkRows,
} from '../entity-wallet-links/entity-wallet-links.public';
import { GatewayActions } from '../governance/gateway-actions';
import type { Reviewer } from './entity-review.contract';
import type {
  ReviewEndedLink,
  ReviewEntitiesPage,
  ReviewEntitiesQuery,
  ReviewEntityDetail,
  ReviewEntityRow,
  ReviewLinkedDRep,
  ReviewManager,
  ReviewTiedAction,
  ReviewUntiedAction,
} from './entity-lookup.contract';
import {
  ENDED_LINKS_SQL,
  LINKED_DREPS_SQL,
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
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly gateway: GatewayActions,
  ) {}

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

  /** One snapshot, so the counts and the lists agree; titles come from the gateway after it. */
  async read(reviewer: Reviewer, slug: string): Promise<ReviewEntityDetail> {
    const read = await this.db.transaction('REPEATABLE READ', async (m) => {
      const [head] = await m.query<
        {
          entity: StoredReviewEntity;
          status: ReviewEntityDetail['status'];
          waiting: ReviewEntityDetail['waiting'];
        }[]
      >(REVIEW_ENTITY_HEAD_SQL, [slug, reviewer.network]);
      if (!head) throw new NotFoundException();
      const id = head.entity.id;
      return {
        head,
        links: await readPublicLinkRows(m, id, reviewer.network),
        ended: await m.query<EndedRow[]>(ENDED_LINKS_SQL, [
          id,
          reviewer.network,
        ]),
        managers: await m.query<
          (Omit<ReviewManager, 'approvedAt'> & { approvedAt: Date })[]
        >(MANAGERS_SQL, [id]),
        actions: await m.query<Omit<ReviewTiedAction, 'id' | 'title'>[]>(
          TIED_ACTIONS_SQL,
          [id, reviewer.network],
        ),
        untied: await m.query<
          (Pick<ReviewUntiedAction, 'ref' | 'reason'> & { untiedAt: Date })[]
        >(UNTIED_ACTIONS_SQL, [id, reviewer.network]),
        dreps: await m.query<ReviewLinkedDRep[]>(LINKED_DREPS_SQL, [
          id,
          reviewer.network,
        ]),
      };
    });
    const { head, links, ended, managers, actions, untied, dreps } = read;
    const titles = await readActionDisplayOrUnknown(
      this.gateway,
      [...links, ...ended, ...actions, ...untied].map((row) => row.ref),
    );
    const action = (ref: string) =>
      actionSummary({ ref, title: titles.title(ref) });
    return {
      entity: reviewEntity(head.entity),
      status: head.status,
      linksInForce: publicLinks(links, titles),
      endedLinks: ended.map((row) => ({
        id: row.id,
        stakeAddress: row.stakeAddress,
        action: action(row.ref),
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
        ...action(row.ref),
        basis: row.basis,
        recordedOn: row.recordedOn,
      })),
      untiedActions: untied.map((row) => ({
        ...action(row.ref),
        untiedAt: row.untiedAt.toISOString(),
        reason: row.reason,
      })),
      dreps,
      waiting: head.waiting,
    };
  }
}
