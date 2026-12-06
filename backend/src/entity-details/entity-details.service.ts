import type { MessageRecipient } from '../entity-messages/entity-message.contract';
import { EntityMessages } from '../entity-messages/entity-messages';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { DataSource, type EntityManager } from 'typeorm';
import { EntityRecordsRepository } from '../entity-registry/entity-records.repository';
import {
  entityPage,
  type EntityPageQuery,
} from '../entity-registry/entity-profile.contract';
import type { Reviewer } from '../entity-review/entity-review.contract';
import {
  REVIEW_ENTITY_SQL,
  reviewEntity,
  type StoredReviewEntity,
} from '../entity-review/review-entity';
import {
  detailLabels,
  reviewedFields,
  type DecideEntityDetail,
  type DecideEntityDetails,
  type DetailChange,
  type DetailField,
  type ReviewDetailGroup,
  type EditEntityDetails,
} from './entity-details.contract';

/** Changes still waiting for a reviewer; the queue and its count read the same rows. */
export const DETAIL_QUEUE_SQL = `state='pending'`;
const columns = `id::text,entity_id AS "entityId",field,old_value AS "oldValue",new_value AS "newValue",submitted_at AS "submittedAt",state,decided_at AS "decidedAt",reason`;
@Injectable()
export class EntityDetailsService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  async manager(
    slug: string,
    stakeKey: string,
    m: Pick<EntityManager, 'query'> = this.db,
    lock = false,
  ): Promise<string> {
    const [entity] = await m.query<{ id: string }[]>(
      `SELECT e.id FROM entities e JOIN entity_slugs s ON s.entity_id=e.id
      WHERE s.slug=$1 AND EXISTS(SELECT 1 FROM entity_claims c WHERE c.entity_id=e.id AND c.stake_key=$2 AND c.state='approved')${lock ? ' FOR UPDATE OF e' : ''}`,
      [slug, stakeKey],
    );
    if (!entity) throw new NotFoundException();
    return entity.id;
  }

  async own(slug: string, stakeKey: string) {
    return this.db.transaction('REPEATABLE READ', async (m) => {
      const id = await this.manager(slug, stakeKey, m);
      const published = await m.query<
        {
          field: DetailField;
          value: unknown;
          source: string;
          recordedOn: string;
        }[]
      >(
        `SELECT field,value,source,recorded_on::text AS "recordedOn" FROM entity_details WHERE entity_id=$1 ORDER BY field`,
        [id],
      );
      const changes = await m.query<DetailChange[]>(
        `SELECT ${columns} FROM entity_detail_changes WHERE entity_id=$1 ORDER BY submitted_at DESC,id DESC`,
        [id],
      );
      return { published, changes };
    });
  }

  async save(
    slug: string,
    stakeKey: string,
    input: EditEntityDetails,
    logo?: {
      value: unknown;
      persist: (m: EntityManager, entityId: string) => Promise<void>;
    },
  ) {
    return this.db.transaction(async (m) => {
      const id = await this.manager(slug, stakeKey, m, true);
      const values: Partial<Record<DetailField, unknown>> = { ...input };
      delete (values as Record<string, unknown>).logoRights;
      if (logo) {
        await logo.persist(m, id);
        values.logo = logo.value;
      }
      if (!Object.keys(values).length)
        throw new BadRequestException('Supply at least one detail or a logo.');
      for (const [field, value] of Object.entries(values) as [
        DetailField,
        unknown,
      ][]) {
        const [old] = await m.query<{ value: unknown }[]>(
          'SELECT value FROM entity_details WHERE entity_id=$1 AND field=$2',
          [id, field],
        );
        if (reviewedFields.has(field)) {
          await m.query(
            `UPDATE entity_detail_changes SET state='superseded',decided_at=clock_timestamp() WHERE entity_id=$1 AND field=$2 AND state='pending'`,
            [id, field],
          );
          // Saving the current public value cancels a previous pending edit without creating another review.
          if (JSON.stringify(old?.value) === JSON.stringify(value)) continue;
          await m.query(
            `INSERT INTO entity_detail_changes(id,entity_id,field,old_value,new_value,submitted_by) VALUES($1,$2,$3,$4::jsonb,$5::jsonb,$6)`,
            [
              randomUUID(),
              id,
              field,
              old ? JSON.stringify(old.value) : null,
              JSON.stringify(value),
              stakeKey,
            ],
          );
          continue;
        }
        if (JSON.stringify(old?.value) === JSON.stringify(value)) continue;
        await this.publish(m, id, field, value);
        await new EntityRecordsRepository(m).append({
          entityId: id,
          change: detailLabels[field],
          author: 'The entity',
        });
      }
      return { saved: true };
    });
  }

  private async publish(
    m: EntityManager,
    id: string,
    field: DetailField,
    value: unknown,
  ) {
    await m.query(
      `INSERT INTO entity_details(entity_id,field,value,source,recorded_on,evidence) VALUES($1,$2,$3::jsonb,'entity',CURRENT_DATE,'From the entity')
      ON CONFLICT(entity_id,field) DO UPDATE SET value=EXCLUDED.value,source=EXCLUDED.source,recorded_on=EXCLUDED.recorded_on,evidence=EXCLUDED.evidence`,
      [id, field, JSON.stringify(value)],
    );
  }

  /** One item per entity with changes waiting, oldest first (spec 18 section 5.3). */
  async queue(page: EntityPageQuery) {
    return this.db.transaction('REPEATABLE READ', async (m) => {
      const groups = await m.query<
        {
          entity: StoredReviewEntity;
          checkedDomains: string[];
          submittedAt: Date;
        }[]
      >(
        `WITH waiting AS (
          SELECT entity_id, min(submitted_at) AS first FROM entity_detail_changes
          WHERE ${DETAIL_QUEUE_SQL} GROUP BY entity_id)
        SELECT (SELECT ${REVIEW_ENTITY_SQL} FROM entities e WHERE e.id=w.entity_id) AS entity,
          ARRAY(SELECT checked_domain FROM entity_claims
            WHERE entity_id=w.entity_id AND state='approved' AND checked_domain IS NOT NULL
            GROUP BY checked_domain ORDER BY min(decided_at), checked_domain) AS "checkedDomains",
          w.first AS "submittedAt"
        FROM waiting w ORDER BY w.first, w.entity_id LIMIT $1 OFFSET $2`,
        [page.pageSize, (page.page - 1) * page.pageSize],
      );
      const changes = await m.query<DetailChange[]>(
        `SELECT ${columns} FROM entity_detail_changes
        WHERE ${DETAIL_QUEUE_SQL} AND entity_id = ANY($1::text[]) ORDER BY submitted_at, id`,
        [groups.map((g) => g.entity.id)],
      );
      const [{ total, totalChanges }] = await m.query<
        { total: number; totalChanges: number }[]
      >(
        `SELECT count(DISTINCT entity_id)::int AS total, count(*)::int AS "totalChanges"
        FROM entity_detail_changes WHERE ${DETAIL_QUEUE_SQL}`,
      );
      const data: ReviewDetailGroup[] = groups.map((group) => ({
        ...group,
        entity: reviewEntity(group.entity),
        changes: changes.filter((c) => c.entityId === group.entity.id),
      }));
      return { ...entityPage(data, total, page), totalChanges };
    });
  }

  /** The one-change route stays until the rebuilt screens (UI Build 13.33) stop using it. */
  async decide(id: string, reviewer: Reviewer, input: DecideEntityDetail) {
    const [before] = await this.db.query<DetailChange[]>(
      `SELECT ${columns} FROM entity_detail_changes WHERE id=$1`,
      [id],
    );
    if (!before) throw new NotFoundException();
    return this.db.transaction(async (m) => {
      await m.query('SELECT id FROM entities WHERE id=$1 FOR UPDATE', [
        before.entityId,
      ]);
      const [change] = await m.query<DetailChange[]>(
        `SELECT ${columns} FROM entity_detail_changes WHERE id=$1 FOR UPDATE`,
        [id],
      );
      if (!change || change.state !== 'pending')
        throw new ConflictException(
          'This change is no longer waiting for review.',
        );
      await this.apply(
        m,
        change,
        reviewer,
        input,
        await EntityMessages.managers(m, [change.entityId]),
      );
      return { decided: true };
    });
  }

  /** Every decision on one entity's changes in one transaction: all are saved, or none. */
  async decideAll(
    entityId: string,
    reviewer: Reviewer,
    input: DecideEntityDetails,
  ) {
    return this.db.transaction(async (m) => {
      const [entity] = await m.query<{ id: string }[]>(
        'SELECT id FROM entities WHERE id=$1 FOR UPDATE',
        [entityId],
      );
      if (!entity) throw new NotFoundException();
      const changes = await m.query<DetailChange[]>(
        `SELECT ${columns} FROM entity_detail_changes
        WHERE id = ANY($1::uuid[]) AND entity_id=$2 AND ${DETAIL_QUEUE_SQL} FOR UPDATE`,
        [input.changes.map((c) => c.id), entityId],
      );
      if (changes.length !== input.changes.length)
        throw new ConflictException(
          'One of these changes is no longer waiting for review. Nothing was saved.',
        );
      // Every change is this entity's, so its managers are read once for the whole save.
      const recipients = await EntityMessages.managers(m, [entityId]);
      for (const decision of input.changes)
        await this.apply(
          m,
          changes.find((c) => c.id === decision.id),
          reviewer,
          decision.decision === 'approve'
            ? { decision: 'approve' }
            : { decision: 'decline', reason: decision.reason },
          recipients,
        );
      return { decided: changes.length };
    });
  }

  /** Expects the entity and the change locked by the caller's transaction, and the entity's managers read in it. */
  private async apply(
    m: EntityManager,
    change: DetailChange,
    reviewer: Reviewer,
    input: DecideEntityDetail,
    recipients: MessageRecipient[],
  ) {
    const id = change.id;
    let recordId: string | null = null;
    if (input.decision === 'approve') {
      const { entityId, field, newValue } = change;
      const [current] = await m.query<{ value: unknown }[]>(
        'SELECT value FROM entity_details WHERE entity_id=$1 AND field=$2',
        [entityId, field],
      );
      const records = new EntityRecordsRepository(m);
      if (field === 'logo') {
        recordId = (
          await records.appendTemplate(entityId, {
            key:
              current === undefined || current.value === null
                ? 'logo_added'
                : 'logo_changed',
            params: {},
          })
        ).id;
      } else if (
        (field === 'name' || field === 'website') &&
        typeof newValue === 'string'
      ) {
        recordId = (
          await records.appendTemplate(entityId, {
            key: field === 'name' ? 'name_changed' : 'website_changed',
            params: {
              old: typeof current?.value === 'string' ? current.value : null,
              new: newValue,
            },
          })
        ).id;
      } else {
        throw new ConflictException(
          'This field does not have a reviewable change.',
        );
      }
      await this.publish(m, entityId, field, newValue);
    }
    await m.query(
      `UPDATE entity_detail_changes SET state=$2,decided_at=clock_timestamp(),reason=$3 WHERE id=$1`,
      [
        id,
        input.decision === 'approve' ? 'approved' : 'declined',
        input.decision === 'decline' ? input.reason : null,
      ],
    );
    await m.query(
      `INSERT INTO entity_review_audit(entity_id,network,reviewer_stake_address,decision,reason,details,record_id) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7)`,
      [
        change.entityId,
        reviewer.network,
        reviewer.stakeKey,
        `detail_${input.decision}`,
        input.decision === 'decline'
          ? input.reason
          : 'Reviewed change approved',
        JSON.stringify({ changeId: id, field: change.field }),
        recordId,
      ],
    );
    if (input.decision === 'approve')
      await EntityMessages.queue(m, 'detail_approved', recipients, {
        field: change.field,
      });
    else
      await EntityMessages.queue(m, 'detail_refused', recipients, {
        field: change.field,
        reason: input.reason,
      });
  }
}
