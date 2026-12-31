import type { EntityRecordTemplate } from '../entity-registry/entity-record-templates';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import { EntityRecordsRepository } from '../entity-registry/entity-records.repository';
import {
  reviewChanges,
  type PrivateReviewDecision,
  type ReviewDecision,
  type Reviewer,
  type TemplatedReviewDecision,
} from './entity-review.contract';

/** Internal decision boundary: callers pass only a server-authenticated reviewer. */
@Injectable()
export class EntityReviewWriter {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  async decide(
    entityId: string,
    reviewer: Reviewer,
    decision: ReviewDecision | TemplatedReviewDecision | PrivateReviewDecision,
    reason: string,
    details: Record<string, unknown>,
    apply: (manager: EntityManager) => Promise<EntityRecordTemplate | void>,
  ) {
    return this.db.transaction(async (m) => {
      const entity = await m.query<Array<{ id: string }>>(
        'SELECT id FROM entities WHERE id=$1 FOR UPDATE',
        [entityId],
      );
      if (!entity.length) throw new NotFoundException();
      const template = await apply(m);
      let recordId: string | null = null;
      if (decision !== 'tie_refused' && decision !== 'work_refused') {
        const records = new EntityRecordsRepository(m);
        const record = template
          ? await records.appendTemplate(entityId, template)
          : await records.append({
              entityId,
              change: reviewChanges[decision as ReviewDecision],
              author: 'Lido Nation',
            });
        recordId = record.id;
      }
      await m.query(
        `INSERT INTO entity_review_audit(entity_id,network,reviewer_stake_address,decision,reason,details,record_id)
        VALUES($1,$2,$3,$4,$5,$6::jsonb,$7)`,
        [
          entityId,
          reviewer.network,
          reviewer.stakeKey,
          decision,
          reason,
          JSON.stringify(details),
          recordId,
        ],
      );
      return { recordId };
    });
  }
}
