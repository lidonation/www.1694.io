import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ConstitutionTexts1796425000000 } from './1796425000000-ConstitutionTexts';
import { RetryUnreachableConstitutionTexts1797000700000 } from './1797000700000-RetryUnreachableConstitutionTexts';

const url = process.env.CONSTITUTION_TEST_DATABASE_URL;

describe.skipIf(!url)('retrying unreachable constitution texts', () => {
  const schema = `constitution_retry_${randomUUID().replaceAll('-', '')}`;
  let admin: DataSource;
  let db: DataSource;

  beforeAll(async () => {
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    db = await new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
    const runner = db.createQueryRunner();
    await new ConstitutionTexts1796425000000().up(runner);
    await runner.release();
  });
  afterAll(async () => {
    await db?.destroy();
    await admin?.query(`DROP SCHEMA "${schema}" CASCADE`);
    await admin?.destroy();
  });

  it('retries only unreachable IPFS texts and reverts only untouched schedules', async () => {
    await db.query(
      `INSERT INTO constitution_texts
         (anchor_hash, anchor_url, text_check, body, source_host, fetched_at, attempts, next_attempt_at)
       VALUES
         ($1, 'ipfs://a', 'unreachable', NULL, NULL, NULL, 20, now() + interval '6 hours'),
         ($2, 'ipfs://b', 'match', 'x', 'ipfs.2lovelaces.com', now(), 1, NULL),
         ($3, 'ipfs://c', 'mismatch', 'y', 'ipfs.2lovelaces.com', now(), 4, now() + interval '6 hours'),
         ($4, 'ipfs://d', NULL, NULL, NULL, NULL, 0, now() + interval '1 hour'),
         ($5, 'https://example.test/e', 'unreachable', NULL, NULL, NULL, 7, now() + interval '2 hours'),
         ($6, 'IPFS://f', 'unreachable', NULL, NULL, NULL, 9, now() + interval '3 hours')`,
      'abcdef'.split('').map((key) => key.repeat(64)),
    );
    const runner = db.createQueryRunner();
    const migration = new RetryUnreachableConstitutionTexts1797000700000();
    const schedule = `SELECT anchor_hash, attempts, next_attempt_at::text FROM constitution_texts ORDER BY anchor_hash`;
    const before = await db.query<unknown[]>(schedule);
    try {
      await migration.up(runner);

      const rows = await db.query<
        { anchor_hash: string; attempts: number; due: boolean | null }[]
      >(
        `SELECT anchor_hash, attempts, next_attempt_at <= now() AS due
         FROM constitution_texts ORDER BY anchor_hash`,
      );
      expect(rows).toEqual([
        { anchor_hash: 'a'.repeat(64), attempts: 0, due: true },
        { anchor_hash: 'b'.repeat(64), attempts: 1, due: null },
        { anchor_hash: 'c'.repeat(64), attempts: 4, due: false },
        { anchor_hash: 'd'.repeat(64), attempts: 0, due: false },
        { anchor_hash: 'e'.repeat(64), attempts: 7, due: false },
        { anchor_hash: 'f'.repeat(64), attempts: 0, due: true },
      ]);
      await db.query(
        `UPDATE constitution_texts SET next_attempt_at = now() + interval '1 minute' WHERE anchor_url = 'IPFS://f'`,
      );
      const leased = await db.query<unknown[]>(schedule);
      await migration.down(runner);
      expect(await db.query(schedule)).toEqual([
        ...before.slice(0, 5),
        leased[5],
      ]);
    } finally {
      await runner.release();
    }
  });
});
