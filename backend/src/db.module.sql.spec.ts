import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseOptions } from './db.module';

const url = process.env.QUOTA_TEST_DB_URL;
const POOL_SIZE = 10;

describe.skipIf(!url)('database connection pool (PostgreSQL)', () => {
  let db: DataSource;

  beforeAll(async () => {
    db = await new DataSource({
      ...databaseOptions(new ConfigService()),
      url,
      entities: [],
      migrations: [],
      migrationsRun: false,
    }).initialize();
  });
  afterAll(() => db?.destroy());

  it('recovers by itself when every connection waits for another one', async () => {
    let holding = 0;
    let allHeld = () => {};
    const full = new Promise<void>((resolve) => (allHeld = resolve));
    const nested = () =>
      db.transaction(async (m) => {
        await m.query('SELECT 1');
        if (++holding === POOL_SIZE) allHeld();
        await full;
        await db.query('SELECT 1');
      });

    const reads = await Promise.allSettled(
      Array.from({ length: POOL_SIZE }, nested),
    );

    expect(reads.some(({ status }) => status === 'rejected')).toBe(true);
    await expect(db.query('SELECT 1 AS up')).resolves.toEqual([{ up: 1 }]);
  }, 20_000);
});
