import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import type { ConfigService } from '@nestjs/config';
import type { Job } from 'bullmq';
import { CommitteeEpochState } from '../entities/governance/committee-epoch-state.entity';
import { CommitteeEpochMember } from '../entities/governance/committee-epoch-member.entity';
import type { CommitteeEpochSnapshot } from '../governance/committee-epoch.types';
import { CommitteeStateWorker } from './committee-state.worker';
const url = process.env.METRICS_TEST_DATABASE_URL;
describe.skipIf(!url)('committee ingestion on disposable PostgreSQL', () => {
  let db: DataSource;
  let worker: CommitteeStateWorker;
  const schema = `committee_writer440_${process.pid}`;
  const snapshot = (): CommitteeEpochSnapshot => ({
    network: 'preview',
    epochNo: 12,
    source: 'fixture',
    complete: true,
    expectedMemberCount: 1,
    confidence: 'normal',
    thresholdNumerator: 2,
    thresholdDenominator: 3,
    members: [
      {
        coldCredential: 'cold',
        hotCredential: 'hot',
        voterAliases: ['hot', 'old'],
        expirationEpoch: 20,
        resigned: false,
      },
    ],
  });
  const run = (s: CommitteeEpochSnapshot) =>
    worker.process({ data: s } as Job<CommitteeEpochSnapshot>);
  beforeAll(async () => {
    db = await new DataSource({
      type: 'postgres',
      url,
      schema,
      extra: { options: `-c search_path=${schema}` },
      entities: [CommitteeEpochState, CommitteeEpochMember],
    }).initialize();
    await db.query(`CREATE SCHEMA ${schema}`);
    await db.synchronize();
    worker = new CommitteeStateWorker(db, {
      get: () => 'preview',
    } as unknown as ConfigService);
  });
  afterAll(async () => {
    await db?.query(`DROP SCHEMA ${schema} CASCADE`);
    if (db?.isInitialized) await db.destroy();
  });
  it('replay and concurrent ingestion leave exactly one complete set', async () => {
    await Promise.all([run(snapshot()), run(snapshot())]);
    expect(
      await db.query(
        `SELECT count(*)::int AS n FROM ${schema}.committee_epoch_members`,
      ),
    ).toEqual([{ n: 1 }]);
    expect(
      await db.query(`SELECT complete FROM ${schema}.committee_epoch_states`),
    ).toEqual([{ complete: true }]);
  });
  it('a failed member write rolls back the header and preserves the previous complete set', async () => {
    await run(snapshot());
    await db.query(
      `ALTER TABLE ${schema}.committee_epoch_members ADD CONSTRAINT reject_bad_key CHECK(hot_credential <> 'bad')`,
    );
    const bad = snapshot();
    bad.members[0].hotCredential = 'bad';
    bad.members[0].voterAliases = ['bad'];
    await expect(run(bad)).rejects.toThrow();
    expect(
      await db.query(
        `SELECT hot_credential FROM ${schema}.committee_epoch_members`,
      ),
    ).toEqual([{ hot_credential: 'hot' }]);
    expect(
      await db.query(`SELECT complete FROM ${schema}.committee_epoch_states`),
    ).toEqual([{ complete: true }]);
  });
});
