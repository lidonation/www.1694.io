import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { VotingCenterFees1796425300000 } from '../migrations/1796425300000-VotingCenterFees';
import { ActionSurveys1796425400000 } from '../migrations/1796425400000-ActionSurveys';
import { VotingCenterNotices } from '../notifications/voting-center-notices';
import { FeeStore } from './fee-store';

const databaseUrl =
  process.env.VOTING_FEE_TEST_DATABASE_URL ??
  process.env.TIMELINE_TEST_DATABASE_URL;
const schema = `test_fee_${randomUUID().replaceAll('-', '')}`;
const db = new DataSource({
  type: 'postgres',
  url: databaseUrl,
  extra: { options: `-c search_path=${schema}` },
});
const migration = new VotingCenterFees1796425300000();
const surveys = new ActionSurveys1796425400000();
const store = new FeeStore(
  db,
  new VotingCenterNotices(db, new ConfigService()),
);
const identity = { role: 'delegator' as const, credential: 'fixture' };
const cleanup = async () => {
  const runner = db.createQueryRunner();
  try {
    await surveys.down(runner);
    await migration.down(runner);
    await runner.query('DROP TABLE proposals');
  } finally {
    await runner.release();
  }
};

beforeAll(async () => {
  if (!databaseUrl) return;
  await db.initialize();
  await db.query(`CREATE SCHEMA ${schema}`);
  const runner = db.createQueryRunner();
  try {
    await migration.up(runner);
    await runner.query('CREATE TABLE proposals (id text PRIMARY KEY)');
    await surveys.up(runner);
  } finally {
    await runner.release();
  }
});
afterAll(async () => {
  if (!db.isInitialized) return;
  try {
    await cleanup();
  } finally {
    await db.query(`DROP SCHEMA ${schema}`);
    await db.destroy();
  }
});

it.skipIf(!databaseUrl)(
  'atomically accepts ten submissions, refuses the rest, and does not bill rejected or self-pay requests',
  async () => {
    const save = async (
      txHash: string,
      mode: 'sponsored' | 'self-pay' = 'sponsored',
      feeInput = txHash,
    ) => {
      await store.save(
        identity,
        {
          txHash,
          unsignedTx: 'fixture',
          mode,
          feeLovelace: '190000',
          walletSigners: [],
          feeInputs: [feeInput],
        },
        1,
        200,
      );
      return txHash;
    };
    const hashes = await Promise.all(
      Array.from({ length: 14 }, (_, i) => save(String(i))),
    );
    const results = await Promise.allSettled(
      hashes.map((hash) => store.beginSubmission(identity, hash, 2)),
    );
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(10);
    for (const result of results)
      if (result.status === 'rejected')
        expect(result.reason).toMatchObject({
          response: { code: 'sponsorship_limit_reached' },
        });
    const first =
      hashes[results.findIndex((result) => result.status === 'fulfilled')];
    expect(await store.beginSubmission(identity, first, 3)).toBe('pending');
    expect(await store.quota(identity)).toBe(10);
    await store.release(first);
    expect(await store.quota(identity)).toBe(9);
    expect(await store.beginSubmission(identity, first, 3)).toBe('started');
    await store.advance(first, 'submitted');
    await store.release(first);
    expect(await store.quota(identity)).toBe(10);
    const second = hashes.filter(
      (_, i) => results[i].status === 'fulfilled',
    )[1];
    await store.advance(second, 'rejected');
    const next = await save('replacement');
    expect(await store.beginSubmission(identity, next, 3)).toBe('started');
    expect(
      await store.beginSubmission(identity, await save('self', 'self-pay'), 3),
    ).toBe('started');
    expect(await store.quota(identity)).toBe(10);
    const other = {
      role: 'delegator' as const,
      credential: 'another credential',
    };
    await store.save(
      other,
      {
        txHash: 'conflict',
        unsignedTx: 'fixture',
        mode: 'sponsored',
        feeLovelace: '190000',
        walletSigners: [],
        feeInputs: [next],
      },
      1,
      200,
    );
    await expect(
      store.beginSubmission(other, 'conflict', 4),
    ).rejects.toMatchObject({ response: { code: 'sponsorship_unavailable' } });
  },
);
