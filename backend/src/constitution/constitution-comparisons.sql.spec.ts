import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, expect, it, describe, vi } from 'vitest';
import { ConstitutionTexts1796425000000 } from '../migrations/1796425000000-ConstitutionTexts';
import { ConstitutionComparisons1796425100000 } from '../migrations/1796425100000-ConstitutionComparisons';
import { COMPARER_VERSION, emptyComparison } from './constitution-comparison';
import { ConstitutionComparisons } from './constitution-comparisons.service';

const url = process.env.CONSTITUTION_TEST_DATABASE_URL;
describe.skipIf(!url)('constitution comparisons kept in Postgres', () => {
  const schema = `comparison_${randomUUID().replaceAll('-', '')}`;
  const from = 'a'.repeat(64),
    to = 'b'.repeat(64);
  let admin: DataSource, db: DataSource;
  beforeAll(async () => {
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    db = await new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
    const runner = db.createQueryRunner();
    try {
      await new ConstitutionTexts1796425000000().up(runner);
      await new ConstitutionComparisons1796425100000().up(runner);
    } finally {
      await runner.release();
    }
    await db.query(
      `INSERT INTO constitution_texts (anchor_hash, anchor_url, text_check, body, source_host, fetched_at, next_attempt_at)
      SELECT hash, 'ipfs://document', 'match', '\\x'::bytea, 'ipfs.2lovelaces.com', now(), null
      FROM unnest($1::text[]) AS hash`,
      [[from, to]],
    );
  });
  afterAll(async () => {
    await db?.destroy();
    await admin?.query(`DROP SCHEMA "${schema}" CASCADE`);
    await admin?.destroy();
  });

  it('computes once across concurrent requests, reuses the saved result, and keeps the reverse separately', async () => {
    const result = emptyComparison();
    const compute = vi.fn(() => result);
    const a = new ConstitutionComparisons(db);
    const b = new ConstitutionComparisons(db);
    await expect(
      Promise.all([a.keep(from, to, compute), b.keep(from, to, compute)]),
    ).resolves.toEqual([result, result]);
    expect(compute).toHaveBeenCalledOnce();
    const restart = new ConstitutionComparisons(db);
    await expect(restart.keep(from, to, compute)).resolves.toEqual(result);
    expect(compute).toHaveBeenCalledOnce();
    await expect(restart.keep(to, from, compute)).resolves.toEqual(result);
    expect(compute).toHaveBeenCalledTimes(2);
    await expect(
      db.query('SELECT count(*)::int AS count FROM constitution_comparisons'),
    ).resolves.toEqual([{ count: 2 }]);
  });

  it('recomputes a pair stored by an earlier comparer version', async () => {
    await db.query(
      `INSERT INTO constitution_comparisons (from_hash, to_hash, comparer_version, result)
      VALUES ($1, $1, $2, '{"stale":true}'::jsonb)`,
      [to, COMPARER_VERSION - 1],
    );
    const result = emptyComparison();
    const compute = vi.fn(() => result);
    await expect(
      new ConstitutionComparisons(db).keep(to, to, compute),
    ).resolves.toEqual(result);
    expect(compute).toHaveBeenCalledOnce();
  });

  it('rolls back a failure without saving it or leaving the pair locked', async () => {
    const comparisons = new ConstitutionComparisons(db);
    await expect(
      comparisons.keep(from, from, () => {
        throw new Error('test failure');
      }),
    ).rejects.toThrow('test failure');
    const compute = vi.fn(emptyComparison);
    await expect(comparisons.keep(from, from, compute)).resolves.toEqual(
      emptyComparison(),
    );
    expect(compute).toHaveBeenCalledOnce();
  });
});
