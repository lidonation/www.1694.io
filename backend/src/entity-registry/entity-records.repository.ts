import type { EntityManager, QueryRunner } from 'typeorm';
import {
  recordEntrySchema,
  type EntityRecordEntry,
} from './entity-registry.schema';

/** Pass the caller's transaction manager so the change and its Record commit together. */
export class EntityRecordsRepository {
  constructor(
    private readonly db: Pick<EntityManager | QueryRunner, 'query'>,
  ) {}

  async append(input: EntityRecordEntry): Promise<{ id: string }> {
    const entry = recordEntrySchema.parse(input);
    const rows = (await this.db.query(
      entry.reason === undefined
        ? `INSERT INTO entity_records(entity_id,change,author) VALUES($1,$2,$3) RETURNING id::text`
        : `INSERT INTO entity_records(entity_id,change,author,reason) VALUES($1,$2,$3,$4) RETURNING id::text`,
      [entry.entityId, entry.change, entry.author, entry.reason].slice(
        0,
        entry.reason === undefined ? 3 : 4,
      ),
    )) as { id: string }[];
    return rows[0];
  }
}
