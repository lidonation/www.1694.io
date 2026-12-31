import type { DataSource, EntityManager } from 'typeorm';
import { MERGE_NETWORK_SQL } from '../entity-review/entity-merge.sql';

/** Runs in a transaction that is rolled back, so the tests do not depend on each other. */
export async function isolated(
  db: DataSource,
  run: (m: EntityManager) => Promise<void>,
) {
  const r = db.createQueryRunner();
  await r.connect();
  await r.startTransaction();
  try {
    await run(r.manager);
  } finally {
    await r.rollbackTransaction();
    await r.release();
  }
}

/** `goes` becomes part of `stays`, as `EntityMergeService.merge` does it. */
export async function mergeNetwork(
  m: EntityManager,
  goes: string,
  stays: string,
) {
  await m.query(
    `INSERT INTO entity_merges(entity_id,into_entity_id,record_id)
    SELECT $1,$2,max(id) FROM entity_records WHERE entity_id=$2`,
    [goes, stays],
  );
  for (const sql of MERGE_NETWORK_SQL) await m.query(sql, [goes, stays]);
}
