import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import { EntityRecordsRepository } from '../entity-registry/entity-records.repository';
import {
  reviewChanges,
  type ReviewDecision,
  type Reviewer,
} from './entity-review.contract';

/** Internal decision boundary: callers pass only a server-authenticated reviewer. */
@Injectable()
export class EntityReviewWriter {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  async decide(
    entityId: string,
    reviewer: Reviewer,
    decision: ReviewDecision,
    reason: string,
    details: Record<string, unknown>,
    apply: (manager: EntityManager) => Promise<void>,
  ) {
    return this.db.transaction(async (m) => {
      const entity = await m.query<Array<{ id: string }>>(
        'SELECT id FROM entities WHERE id=$1 FOR UPDATE',
        [entityId],
      );
      if (!entity.length) throw new NotFoundException();
      await apply(m);
      const record = await new EntityRecordsRepository(m).append({
        entityId,
        change: reviewChanges[decision],
        author: 'Lido Nation',
      });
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
          record.id,
        ],
      );
      return { recordId: record.id };
    });
  }
}
