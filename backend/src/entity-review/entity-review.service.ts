import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { Reviewer, ReviewTie } from './entity-review.contract';
import { EntityReviewWriter } from './entity-review.writer';
import type { EntityPageQuery } from '../entity-registry/entity-profile.contract';
import { DROP_UNHELD_WORK_LINKS_SQL } from '../entity-registry/entity-work.sql';

@Injectable()
export class EntityReviewService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly writer: EntityReviewWriter,
  ) {}

  async list(entityId: string, reviewer: Reviewer, page: EntityPageQuery) {
    return this.db.transaction('REPEATABLE READ', async (m) => {
      if (
        !(
          await m.query<Array<{ id: string }>>(
            'SELECT id FROM entities WHERE id=$1',
            [entityId],
          )
        ).length
      )
        throw new NotFoundException();
      const data = await m.query<Array<{ value: unknown }>>(
        `SELECT value FROM (
        SELECT 'action:' || action_ref AS key, jsonb_build_object('kind','action','actionRef',action_ref,'basis',basis,'recordedOn',recorded_on::text) AS value
          FROM entity_governance_actions WHERE entity_id=$1 AND network=$2
        UNION ALL
        SELECT 'proposal:' || proposal_source || ':' || proposal_id AS key, jsonb_build_object('kind','proposal','proposalSource',proposal_source,'proposalId',proposal_id,'basis',basis,'recordedOn',recorded_on::text) AS value
          FROM entity_proposals WHERE entity_id=$1 AND network=$2
        ) ties ORDER BY key,value::text LIMIT $3 OFFSET $4`,
        [
          entityId,
          reviewer.network,
          page.pageSize,
          (page.page - 1) * page.pageSize,
        ],
      );
      return {
        data: data.map((row) => row.value),
        page: page.page,
        pageSize: page.pageSize,
      };
    });
  }

  add(entityId: string, tie: ReviewTie, reviewer: Reviewer) {
    return this.writer.decide(
      entityId,
      reviewer,
      'proposal_tied',
      tie.basis,
      {
        kind: 'proposal',
        proposalSource: tie.proposalSource,
        proposalId: tie.proposalId,
      },
      async (m) => {
        const rows = await m.query<unknown[]>(
          `INSERT INTO entity_proposals(entity_id,network,proposal_source,proposal_id,basis,recorded_on,evidence)
        VALUES($1,$2,$3,$4,'lido_nation',CURRENT_DATE,$5) ON CONFLICT DO NOTHING RETURNING entity_id`,
          [
            entityId,
            reviewer.network,
            tie.proposalSource,
            tie.proposalId,
            tie.basis,
          ],
        );
        if (!rows.length)
          throw new ConflictException('This tie already exists');
      },
    );
  }

  remove(entityId: string, tie: ReviewTie, reviewer: Reviewer) {
    return this.writer.decide(
      entityId,
      reviewer,
      'proposal_untied',
      tie.basis,
      {
        kind: 'proposal',
        proposalSource: tie.proposalSource,
        proposalId: tie.proposalId,
      },
      async (m) => {
        const rows = await m.query<unknown[]>(
          `WITH removed AS (DELETE FROM entity_proposals WHERE entity_id=$1 AND network=$2 AND proposal_source=$3 AND proposal_id=$4 RETURNING entity_id) SELECT entity_id FROM removed`,
          [entityId, reviewer.network, tie.proposalSource, tie.proposalId],
        );
        if (!rows.length) throw new NotFoundException();
        await m.query(DROP_UNHELD_WORK_LINKS_SQL, [entityId]);
      },
    );
  }
}
