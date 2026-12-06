import {
  TITLE_SQL,
  actionByRefJoin,
} from '../governance-actions/governance-actions.sql';
import { canonicalActionId } from '../proposals/proposal-votes.service';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import { EntityMessages } from '../entity-messages/entity-messages';
import type { Reviewer, ReviewTie } from './entity-review.contract';
import { EntityReviewWriter } from './entity-review.writer';
import type { EntityPageQuery } from '../entity-registry/entity-profile.contract';

/** Audit details name the target only; the free-text basis is stored once, as the reason. */
function auditTarget(tie: ReviewTie) {
  return tie.kind === 'action'
    ? { kind: tie.kind, actionRef: tie.actionRef }
    : {
        kind: tie.kind,
        proposalSource: tie.proposalSource,
        proposalId: tie.proposalId,
      };
}

function target(tie: ReviewTie, entityId: string, reviewer: Reviewer) {
  return tie.kind === 'action'
    ? {
        table: 'entity_governance_actions',
        columns: 'action_ref',
        where: 'action_ref=$3',
        values: [entityId, reviewer.network, tie.actionRef],
      }
    : {
        table: 'entity_proposals',
        columns: 'proposal_source,proposal_id',
        where: 'proposal_source=$3 AND proposal_id=$4',
        values: [
          entityId,
          reviewer.network,
          tie.proposalSource,
          tie.proposalId,
        ],
      };
}

async function actionTitle(m: EntityManager, actionRef: string) {
  const [action] = await m.query<{ title: string | null }[]>(
    `SELECT ${TITLE_SQL} AS title FROM (SELECT $1::text AS action_ref) a ${actionByRefJoin('a.action_ref')}`,
    [actionRef],
  );
  return action?.title?.trim() || canonicalActionId(actionRef);
}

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
    const t = target(tie, entityId, reviewer);
    const placeholders = t.values.map((_, i) => `$${i + 1}`).join(',');
    return this.writer.decide(
      entityId,
      reviewer,
      tie.kind === 'action' ? 'action_tied' : 'proposal_tied',
      tie.basis,
      auditTarget(tie),
      async (m) => {
        const rows: unknown[] = await m.query(
          `INSERT INTO ${t.table}(entity_id,network,${t.columns},basis,recorded_on,evidence)
          VALUES(${placeholders},'lido_nation',CURRENT_DATE,$${t.values.length + 1}) ON CONFLICT DO NOTHING RETURNING entity_id`,
          [...t.values, tie.basis],
        );
        if (!rows.length)
          throw new ConflictException('This tie already exists');
        if (tie.kind === 'action') {
          const title = await actionTitle(m, tie.actionRef);
          await EntityMessages.queue(
            m,
            'action_tied',
            await EntityMessages.managers(m, [entityId]),
            { title },
          );
          return { key: 'action_tied', params: { title } };
        }
      },
    );
  }

  remove(entityId: string, tie: ReviewTie, reviewer: Reviewer) {
    const t = target(tie, entityId, reviewer);
    return this.writer.decide(
      entityId,
      reviewer,
      tie.kind === 'action' ? 'action_untied' : 'proposal_untied',
      tie.basis,
      auditTarget(tie),
      async (m) => {
        const rows: unknown[] = await m.query(
          `WITH removed AS (DELETE FROM ${t.table} WHERE entity_id=$1 AND network=$2 AND ${t.where} RETURNING entity_id) SELECT entity_id FROM removed`,
          t.values,
        );
        if (!rows.length) throw new NotFoundException();
        if (tie.kind !== 'action') return;
        const recipients = await EntityMessages.managers(m, [entityId]);
        if (recipients.length)
          await EntityMessages.queue(m, 'action_untied', recipients, {
            title: await actionTitle(m, tie.actionRef),
            date: await EntityMessages.today(m),
            reason: tie.basis,
          });
      },
    );
  }
}
