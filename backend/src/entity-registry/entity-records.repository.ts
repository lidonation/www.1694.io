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
    // Only a wallet-link ending carries a public reason; other writers keep the original columns.
    const rows = (await (entry.reason === undefined
      ? this.db.query(
          `INSERT INTO entity_records(entity_id,change,author) VALUES($1,$2,$3) RETURNING id::text`,
          [entry.entityId, entry.change, entry.author],
        )
      : this.db.query(
          `INSERT INTO entity_records(entity_id,change,author,reason) VALUES($1,$2,$3,$4) RETURNING id::text`,
          [entry.entityId, entry.change, entry.author, entry.reason],
        ))) as { id: string }[];
    return rows[0];
  }
}
