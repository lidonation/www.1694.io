import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { DRep, Ed25519KeyHash } from '@emurgo/cardano-serialization-lib-nodejs';
import type { ConfigService } from '@nestjs/config';
import type { Job } from 'bullmq';
import type { DRepEpochSnapshot } from '../governance/drep-epoch';
import {
  DRepStakeEpochWorker,
  DREP_BACKFILL_EPOCHS_SQL,
} from './drep-stake-epoch.worker';
const url = process.env.METRICS_TEST_DATABASE_URL;
describe.skipIf(!url)('complete DRep ingestion on PostgreSQL', () => {
  let db: DataSource;
  let worker: DRepStakeEpochWorker;
  const schema = `drep441_${process.pid}`;
  const snapshot = (): DRepEpochSnapshot => {
    const hash = Ed25519KeyHash.from_hex('01'.repeat(28));
    const drep = DRep.new_key_hash(hash);
    const voter = drep.to_bech32(true);
    drep.free();
    hash.free();
    return {
      network: 'preview',
      epoch: 12,
      complete: true,
      source: 'fixture',
      expectedMembers: 3,
      expectedTotalLovelace: '12345678901234570',
      members: [
        { voter, amountLovelace: '12345678901234567', active: false },
        { voter: 'drep_always_abstain', amountLovelace: '1', active: true },
        {
          voter: 'drep_always_no_confidence',
          amountLovelace: '2',
          active: true,
        },
      ],
    };
  };
  const run = (s = snapshot()) =>
    worker.process({ data: s } as Job<DRepEpochSnapshot>);
  beforeAll(async () => {
    db = await new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
    await db.query(`CREATE SCHEMA ${schema};
      CREATE TABLE governance_stake_epochs(body text,epoch_no integer,expected_members integer,complete boolean,source text,captured_at timestamptz DEFAULT now(),PRIMARY KEY(body,epoch_no));
      CREATE TABLE governance_stake_epoch_members(body text,epoch_no integer,voter text,amount_lovelace bigint,active boolean,default_vote text,PRIMARY KEY(body,epoch_no,voter),FOREIGN KEY(body,epoch_no) REFERENCES governance_stake_epochs(body,epoch_no) ON DELETE CASCADE);
      CREATE TABLE drep_stake_epoch_provenance(body text DEFAULT 'drep',epoch_no integer PRIMARY KEY,network text,expected_total_lovelace bigint,FOREIGN KEY(body,epoch_no) REFERENCES governance_stake_epochs(body,epoch_no) ON DELETE CASCADE);
      CREATE TABLE proposals(ratified_epoch integer,dropped_epoch integer,expired_epoch integer,enacted_epoch integer);
      INSERT INTO proposals VALUES (12,NULL,NULL,NULL);`);
    worker = new DRepStakeEpochWorker(db, {
      get: () => 'preview',
    } as unknown as ConfigService);
  });
  beforeEach(async () => {
    await db.query('TRUNCATE governance_stake_epochs CASCADE');
  });
  afterAll(async () => {
    await db?.query(`DROP SCHEMA ${schema} CASCADE`);
    if (db?.isInitialized) await db.destroy();
  });
  it('serializes concurrent replay and preserves a complete epoch unchanged', async () => {
    await Promise.all([run(), run()]);
    expect(
      await db.query(
        'SELECT complete,expected_members FROM governance_stake_epochs',
      ),
    ).toEqual([{ complete: true, expected_members: 3 }]);
    expect(
      await db.query(
        'SELECT expected_total_lovelace::text AS total,network FROM drep_stake_epoch_provenance',
      ),
    ).toEqual([{ total: '12345678901234570', network: 'preview' }]);
    expect(
      await db.query(
        "SELECT amount_lovelace::text AS amount,active FROM governance_stake_epoch_members WHERE voter NOT LIKE 'drep_always%'",
      ),
    ).toEqual([{ amount: '12345678901234567', active: false }]);
    const changed = snapshot();
    changed.members[1].amountLovelace = '0';
    changed.members[2].amountLovelace = '3';
    await run(changed);
    expect(
      await db.query(
        "SELECT amount_lovelace::text AS amount FROM governance_stake_epoch_members WHERE voter='drep_always_abstain'",
      ),
    ).toEqual([{ amount: '1' }]);
    const incompatible = snapshot();
    incompatible.expectedTotalLovelace = '3';
    incompatible.members[0].amountLovelace = '0';
    await expect(run(incompatible)).rejects.toThrow('Immutable');
  });
  it('does not mark an invalid count or total complete, and does not replace rolling rows', async () => {
    for (const field of ['expectedMembers', 'expectedTotalLovelace'] as const) {
      const s = snapshot();
      if (field === 'expectedMembers') s.expectedMembers++;
      else s.expectedTotalLovelace = '1';
      await expect(run(s)).rejects.toThrow();
    }
    expect(await db.query('SELECT * FROM governance_stake_epochs')).toEqual([]);
  });
  it('rolls back header, members and provenance together if the final write fails', async () => {
    await db.query(
      "ALTER TABLE drep_stake_epoch_provenance ADD CONSTRAINT fail_fixture CHECK(network <> 'preview')",
    );
    try {
      await expect(run()).rejects.toThrow();
      expect(await db.query('SELECT * FROM governance_stake_epochs')).toEqual(
        [],
      );
      expect(
        await db.query('SELECT * FROM governance_stake_epoch_members'),
      ).toEqual([]);
    } finally {
      await db.query(
        'ALTER TABLE drep_stake_epoch_provenance DROP CONSTRAINT fail_fixture',
      );
    }
    await run();
  });
  it('does not legitimize a legacy complete marker that lacks source controls', async () => {
    await db.query(
      "INSERT INTO governance_stake_epochs VALUES ('drep',12,3,true,'legacy',now())",
    );
    await expect(run()).rejects.toThrow('missing provenance');
    expect(await db.query('SELECT * FROM drep_stake_epoch_provenance')).toEqual(
      [],
    );
  });
  it('selects three missing epochs from earliest evaluation and resumes', async () => {
    expect(await db.query(DREP_BACKFILL_EPOCHS_SQL, [20])).toEqual([
      { epoch_no: 12 },
      { epoch_no: 13 },
      { epoch_no: 14 },
    ]);
    await run();
    expect(await db.query(DREP_BACKFILL_EPOCHS_SQL, [20])).toEqual([
      { epoch_no: 13 },
      { epoch_no: 14 },
      { epoch_no: 15 },
    ]);
  });
  it('never reselects an immutable epoch the worker must reject, so a batch cannot stall', async () => {
    await db.query(
      `INSERT INTO governance_stake_epochs VALUES ('drep',12,3,true,'legacy',now()),('drep',13,3,true,'other',now()),('drep',14,3,true,'other',now());
      INSERT INTO drep_stake_epoch_provenance VALUES ('drep',13,'mainnet',3),('drep',14,'mainnet',3)`,
    );
    expect(await db.query(DREP_BACKFILL_EPOCHS_SQL, [20])).toEqual([
      { epoch_no: 15 },
      { epoch_no: 16 },
      { epoch_no: 17 },
    ]);
  });
});
