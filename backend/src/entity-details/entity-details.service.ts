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
  detailLabels,
  reviewedFields,
  type DecideEntityDetail,
  type DetailChange,
  type DetailField,
  type QueuedDetailChange,
  type EditEntityDetails,
} from './entity-details.contract';

const columns = `id::text,entity_id AS "entityId",field,old_value AS "oldValue",new_value AS "newValue",submitted_at AS "submittedAt",state,decided_at AS "decidedAt",reason`;
const queued = `c.id::text,c.entity_id AS "entityId",c.field,c.old_value AS "oldValue",c.new_value AS "newValue",c.submitted_at AS "submittedAt",c.state,c.decided_at AS "decidedAt",c.reason`;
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

  async queue(page: EntityPageQuery) {
    return this.db.transaction('REPEATABLE READ', async (m) => {
      // The reviewer sees each profile by its current public name and canonical address.
      const rows = await m.query<QueuedDetailChange[]>(
        `SELECT ${queued}, e.slug AS "entitySlug", n.value #>> '{}' AS "entityName"
        FROM entity_detail_changes c JOIN entities e ON e.id=c.entity_id
        LEFT JOIN entity_details n ON n.entity_id=c.entity_id AND n.field='name'
        WHERE c.state='pending' ORDER BY c.submitted_at,c.id LIMIT $1 OFFSET $2`,
        [page.pageSize, (page.page - 1) * page.pageSize],
      );
      const [{ total }] = await m.query<{ total: number }[]>(
        `SELECT count(*)::int AS total FROM entity_detail_changes WHERE state='pending'`,
      );
      return entityPage(rows, total, page);
    });
  }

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
      const recipients = await EntityMessages.managers(m, [change.entityId]);
      if (input.decision === 'approve')
        await EntityMessages.queue(m, 'detail_approved', recipients, {
          field: change.field,
        });
      else
        await EntityMessages.queue(m, 'detail_refused', recipients, {
          field: change.field,
          reason: input.reason,
        });
      return { decided: true };
    });
  }
}
