import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { UnrecoverableError, type Job } from 'bullmq';
import {
  Credential,
  Ed25519KeyHash,
  RewardAddress,
} from '@emurgo/cardano-serialization-lib-nodejs';
import { DelegatorStakeEpochWorker } from './delegator-stake-epoch.worker';
import { DelegatorStakeEpochs1795995000000 } from '../../../backend/src/migrations/1795995000000-DelegatorStakeEpochs';
const url = process.env.METRICS_TEST_DATABASE_URL;
describe.skipIf(!url)('delegator boundary persistence on PostgreSQL', () => {
  let db: DataSource, worker: DelegatorStakeEpochWorker;
  const address = RewardAddress.new(
    0,
    Credential.from_keyhash(Ed25519KeyHash.from_hex('ab'.repeat(28))),
  )
    .to_address()
    .to_bech32();
  const snapshot = () => ({
    network: 'preview',
    drepId: 'drep_always_abstain',
    epoch: 10,
    boundaryTime: '2026-01-01T00:00:00.000Z',
    boundarySlot: '1000',
    blockHash: 'ab'.repeat(32),
    source: 'ledger-test',
    sourceRevision: 'revision-1',
    evidenceRef: 'receipt-1',
    stakeKind: 'drep_controlled_including_rewards',
    transitionsComplete: true,
    expectedMembers: 1,
    expectedTotalLovelace: '9007199254740993',
    members: [
      {
        stakeAddress: address,
        amountLovelace: '9007199254740993',
        continuous: true,
      },
    ],
  });
  beforeAll(async () => {
    const admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query('CREATE SCHEMA delegator_worker_test');
    await admin.destroy();
    db = await new DataSource({
      type: 'postgres',
      url,
      extra: { options: '-c search_path=delegator_worker_test' },
    }).initialize();
    const runner = db.createQueryRunner();
    await new DelegatorStakeEpochs1795995000000().up(runner);
    await runner.release();
    worker = new DelegatorStakeEpochWorker(
      db,
      new ConfigService({ DREP_SNAPSHOT_NETWORK: 'preview' }),
    );
  });
  afterAll(async () => {
    await db?.query('DROP SCHEMA delegator_worker_test CASCADE');
    if (db?.isInitialized) await db.destroy();
  });
  it('commits exact bigint rows with the marker and replays idempotently', async () => {
    const job = { data: snapshot() } as Job<unknown>;
    await worker.process(job);
    await worker.process(job);
    expect(
      await db.query(
        'SELECT amount_lovelace::text AS amount FROM delegator_stake_epoch_members',
      ),
    ).toEqual([{ amount: '9007199254740993' }]);
    expect(
      await db.query('SELECT complete FROM delegator_stake_epochs'),
    ).toEqual([{ complete: true }]);
    const conflict = snapshot();
    conflict.evidenceRef = 'different';
    await expect(
      worker.process({ data: conflict } as Job<unknown>),
    ).rejects.toThrow('Immutable boundary differs');
    await expect(
      worker.process({ data: conflict } as Job<unknown>),
    ).rejects.toBeInstanceOf(UnrecoverableError);
    const mainnet = new DelegatorStakeEpochWorker(
      db,
      new ConfigService({ DREP_SNAPSHOT_NETWORK: 'mainnet' }),
    );
    await expect(
      mainnet.process({
        data: {
          ...snapshot(),
          network: 'mainnet',
          expectedMembers: 0,
          expectedTotalLovelace: '0',
          members: [],
        },
      } as Job<unknown>),
    ).rejects.toThrow(
      new UnrecoverableError('Snapshot database network mismatch'),
    );
  });
  it('rejects partial or malformed payloads without storing or completing an epoch', async () => {
    const s = snapshot();
    s.epoch = 11;
    s.expectedMembers = 2;
    await expect(
      worker.process({ data: s } as Job<unknown>),
    ).rejects.toBeInstanceOf(UnrecoverableError);
    expect(
      await db.query('SELECT * FROM delegator_stake_epochs WHERE epoch_no=11'),
    ).toEqual([]);
  });
  it('rolls back a cross-target duplicate account then accepts a corrected retry', async () => {
    const s = snapshot();
    s.drepId = 'drep_always_no_confidence';
    const duplicate = worker.process({ data: s } as Job<unknown>);
    await expect(duplicate).rejects.toThrow();
    await expect(duplicate).rejects.not.toBeInstanceOf(UnrecoverableError);
    expect(
      await db.query(
        "SELECT * FROM delegator_stake_epochs WHERE drep_id='drep_always_no_confidence'",
      ),
    ).toEqual([]);
    s.expectedMembers = 0;
    s.expectedTotalLovelace = '0';
    s.members = [];
    await worker.process({ data: s } as Job<unknown>);
    expect(
      await db.query(
        "SELECT complete FROM delegator_stake_epochs WHERE drep_id='drep_always_no_confidence'",
      ),
    ).toEqual([{ complete: true }]);
  });
  it('revokes dependent rows when a boundary is invalidated for rollback/repair', async () => {
    await db.query(
      "DELETE FROM delegator_stake_epochs WHERE drep_id='drep_always_abstain'",
    );
    expect(
      await db.query('SELECT * FROM delegator_stake_epoch_members'),
    ).toEqual([]);
  });
  it('derives the newer pair when history arrives newest-first, and invalidation/replay never duplicates events', async () => {
    const older = snapshot();
    older.epoch = 20;
    older.expectedTotalLovelace = '100000000000';
    older.members[0].amountLovelace = '100000000000';
    const newer = snapshot();
    newer.epoch = 21;
    newer.boundarySlot = '2000';
    newer.boundaryTime = '2026-01-06T00:00:00.000Z';
    newer.expectedTotalLovelace = '101000000000';
    newer.members[0].amountLovelace = '101000000000';
    await worker.process({ data: newer } as Job<unknown>);
    expect(
      await db.query('SELECT * FROM delegator_stake_change_events'),
    ).toEqual([]);
    await worker.process({ data: older } as Job<unknown>);
    await worker.process({ data: older } as Job<unknown>);
    expect(
      await db.query(
        'SELECT delta_lovelace::text AS delta,stake_after_lovelace::text AS after FROM delegator_stake_change_events',
      ),
    ).toEqual([{ delta: '1000000000', after: '101000000000' }]);
    await db.query(
      'UPDATE delegator_stake_epochs SET complete=false WHERE epoch_no=20',
    );
    expect(
      await db.query('SELECT * FROM delegator_stake_change_events'),
    ).toEqual([]);
    await worker.process({ data: older } as Job<unknown>);
    expect(
      await db.query(
        'SELECT count(*)::int AS count FROM delegator_stake_change_events',
      ),
    ).toEqual([{ count: 1 }]);
    await db.query('DELETE FROM delegator_stake_epochs WHERE epoch_no=20');
    expect(
      await db.query('SELECT * FROM delegator_stake_change_events'),
    ).toEqual([]);
  });

  it('inventories missing epochs newest-first from the first known registration or automatic-option delegation', async () => {
    await db.query(`CREATE TABLE drep_timeline_event(drep_id text,event_type text,epoch int);
      INSERT INTO drep_timeline_event VALUES('drep-test','registration',4),('drep-test','registration',6),
      ('drep_always_abstain','registration',5),('drep_always_abstain','delegation',7),('drep_always_abstain','delegation',8)`);
    const script = readFileSync(
      resolve(__dirname, '../../scripts/delegator-stake-backfill.sql'),
      'utf8',
    )
      .replace(/^\\set.*$/gm, '')
      .replaceAll(":'network'", "'preview'");
    const inventory = (id: string, current = 23) =>
      db.query<
        Array<{ first_boundary: number; next_epochs: number[]; status: string }>
      >(
        script
          .replaceAll(":'current_epoch'", `'${current}'`)
          .replaceAll(":'drep_id'", `'${id}'`)
          .replaceAll(":'aliases'", `'["${id}"]'`),
      );
    expect((await inventory('drep-test'))[0]).toMatchObject({
      first_boundary: 4,
      next_epochs: [23, 22, 21],
      status: 'inventory_only_authoritative_source_required',
    });
    expect((await inventory('drep_always_abstain'))[0]).toMatchObject({
      first_boundary: 7,
      next_epochs: [23, 22, 20],
    });
    expect((await inventory('drep_always_abstain', 8))[0].next_epochs).toEqual([
      8, 7, 6,
    ]);
    const s = snapshot();
    s.epoch = 22;
    s.expectedMembers = 0;
    s.expectedTotalLovelace = '0';
    s.members = [];
    await worker.process({ data: s } as Job<unknown>);
    expect((await inventory('drep_always_abstain'))[0].next_epochs).toEqual([
      23, 20, 19,
    ]);
  });
  it('has a working migration down path', async () => {
    const runner = db.createQueryRunner();
    await new DelegatorStakeEpochs1795995000000().down(runner);
    await runner.release();
    expect(
      await db.query("SELECT to_regclass('delegator_stake_epochs') AS table"),
    ).toEqual([{ table: null }]);
  });
});
