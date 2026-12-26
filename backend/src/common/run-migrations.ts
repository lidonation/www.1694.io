import type { EventEmitter } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import type { DataSource, Migration } from 'typeorm';

/** Any fixed number no other advisory lock in this database uses. */
export const MIGRATION_LOCK = 16940815;

/**
 * Applies pending migrations one pod at a time. Backend pods start together, and
 * TypeORM takes no lock, so two could each apply the same data change (#815).
 *
 * The lock belongs to a transaction because connections go through a pooler in
 * transaction mode. Waiting polls instead of blocking: a blocked statement holds
 * a snapshot, and CREATE INDEX CONCURRENTLY in the other pod would wait for it.
 *
 * Losing the lock's connection frees the lock, so the run stops there: another pod
 * may already be applying the same migration.
 */
export async function runMigrations(
  dataSource: DataSource,
  pollMs = 2000,
): Promise<Migration[]> {
  await dataSource.initialize();
  const lock = dataSource.createQueryRunner();
  try {
    for (;;) {
      await lock.startTransaction();
      const [{ acquired }] = (await lock.query(
        `SELECT pg_try_advisory_xact_lock(${MIGRATION_LOCK}) AS acquired`,
      )) as [{ acquired: boolean }];
      if (acquired) break;
      await lock.rollbackTransaction();
      await sleep(pollMs);
    }
    await lock.query('SET LOCAL idle_in_transaction_session_timeout = 0');
    const connection = (await lock.connect()) as EventEmitter;
    const lost = new Promise<never>((_, reject) => {
      connection.once('end', () =>
        reject(new Error('The migration lock connection closed')),
      );
    });
    return await Promise.race([
      dataSource.runMigrations({ transaction: 'each' }),
      lost,
    ]);
  } finally {
    // Closing the connections ends the transaction, which frees the lock.
    await dataSource.destroy();
  }
}
