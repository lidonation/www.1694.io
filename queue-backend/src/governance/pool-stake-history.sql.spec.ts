import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource, QueryRunner } from 'typeorm';
import { randomUUID } from 'node:crypto';
import {
  replaceStakeEpoch,
  type StakeEpochSnapshot,
} from './pool-stake-history';
import { POOL_BACKFILL_EPOCHS_SQL } from '../workers/pool-stake-sync';
const url = process.env.METRICS_TEST_DATABASE_URL;
describe.skipIf(!url)('atomic pool epoch writes on PostgreSQL', () => {
  let db: DataSource;
  let runner: QueryRunner;
  const schema = `pool_${randomUUID().replaceAll('-', '')}`;
  const snapshot: StakeEpochSnapshot = {
    body: 'spo',
    epoch: 12,
    expectedMembers: 1,
    source: 'fixture',
    members: [
      {
        voter: 'pool',
        amountLovelace: '12345678901234567',
        active: true,
        defaultVote: null,
      },
    ],
  };
  beforeAll(async () => {
    db = await new DataSource({ type: 'postgres', url }).initialize();
    runner = db.createQueryRunner();
    await runner.connect();
    // Mirrors backend migration 1795979000000-AddGovernanceStakeEpochs, plus a 'fail' voter trap.
    await runner.query(`CREATE SCHEMA ${schema}; SET search_path TO ${schema};
      CREATE TABLE governance_stake_epochs (
        body text NOT NULL CHECK (body IN ('drep', 'spo')),
        epoch_no integer NOT NULL CHECK (epoch_no >= 0),
        expected_members integer NOT NULL CHECK (expected_members >= 0),
        complete boolean NOT NULL DEFAULT false,
        source text NOT NULL,
        captured_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (body, epoch_no)
      );
      CREATE TABLE governance_stake_epoch_members (
        body text NOT NULL,
        epoch_no integer NOT NULL,
        voter text NOT NULL CHECK (length(voter) > 0 AND voter <> 'fail'),
        amount_lovelace bigint NOT NULL CHECK (amount_lovelace >= 0 AND amount_lovelace <= 45000000000000000),
        active boolean NOT NULL,
        default_vote text CHECK (default_vote IN ('none', 'abstain', 'no_confidence')),
        PRIMARY KEY (body, epoch_no, voter),
        FOREIGN KEY (body, epoch_no) REFERENCES governance_stake_epochs(body, epoch_no) ON DELETE CASCADE
      );
      CREATE TABLE proposals(ratified_epoch integer,dropped_epoch integer,expired_epoch integer,enacted_epoch integer);
      INSERT INTO proposals VALUES (12,NULL,NULL,NULL)`);
  });
  beforeEach(async () => {
    await runner.query(
      'TRUNCATE governance_stake_epoch_members, governance_stake_epochs',
    );
  });
  afterAll(async () => {
    await runner?.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await runner?.release();
    if (db?.isInitialized) await db.destroy();
  });
  it('replays atomically without losing bigint precision and protects complete epochs', async () => {
    await replaceStakeEpoch(runner.manager, snapshot);
    await replaceStakeEpoch(runner.manager, snapshot);
    expect(
      await runner.query(
        'SELECT amount_lovelace::text,default_vote FROM governance_stake_epoch_members',
      ),
    ).toEqual([{ amount_lovelace: '12345678901234567', default_vote: null }]);
    expect(
      await runner.query('SELECT complete FROM governance_stake_epochs'),
    ).toEqual([{ complete: false }]);
    await replaceStakeEpoch(runner.manager, {
      ...snapshot,
      members: [{ ...snapshot.members[0], defaultVote: 'none' }],
    });
    await replaceStakeEpoch(runner.manager, snapshot);
    expect(
      await runner.query('SELECT complete FROM governance_stake_epochs'),
    ).toEqual([{ complete: true }]);
    expect(
      await runner.query(
        'SELECT default_vote FROM governance_stake_epoch_members',
      ),
    ).toEqual([{ default_vote: 'none' }]);
  });
  it('rolls back the header and rows together after an insert failure', async () => {
    await expect(
      replaceStakeEpoch(runner.manager, {
        ...snapshot,
        epoch: 13,
        members: [{ ...snapshot.members[0], voter: 'fail' }],
      }),
    ).rejects.toThrow();
    expect(
      await runner.query(
        'SELECT epoch_no FROM governance_stake_epochs WHERE epoch_no=13',
      ),
    ).toEqual([]);
  });
  it('starts at the earliest evaluation epoch, skips complete epochs, and selects only three', async () => {
    await replaceStakeEpoch(runner.manager, {
      ...snapshot,
      members: [{ ...snapshot.members[0], defaultVote: 'none' }],
    });
    expect(await runner.query(POOL_BACKFILL_EPOCHS_SQL, [20])).toEqual([
      { epoch_no: 13 },
      { epoch_no: 14 },
      { epoch_no: 15 },
    ]);
  });
  it('keeps the rest of the batch when one epoch write fails inside its transaction', async () => {
    await runner.startTransaction();
    try {
      await runner.query('INSERT INTO proposals VALUES (30,NULL,NULL,NULL)');
      await expect(
        replaceStakeEpoch(runner.manager, {
          ...snapshot,
          epoch: 14,
          members: [{ ...snapshot.members[0], voter: 'fail' }],
        }),
      ).rejects.toThrow();
      await replaceStakeEpoch(runner.manager, { ...snapshot, epoch: 15 });
      await runner.commitTransaction();
    } finally {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
    }
    expect(
      await runner.query(
        'SELECT count(*)::int AS n FROM proposals WHERE ratified_epoch=30',
      ),
    ).toEqual([{ n: 1 }]);
    expect(
      await runner.query('SELECT epoch_no FROM governance_stake_epochs'),
    ).toEqual([{ epoch_no: 15 }]);
    await runner.query('DELETE FROM proposals WHERE ratified_epoch=30');
  });
});
