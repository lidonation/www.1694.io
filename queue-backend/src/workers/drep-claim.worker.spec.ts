import 'reflect-metadata';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { UnrecoverableError } from 'bullmq';
import { DrepClaimWorker } from './drep-claim.worker';

describe('queue production claim transaction (PostgreSQL)', () => {
  let db: DataSource;
  let worker: DrepClaimWorker;
  const dto = {
    voter_id: 'drep',
    drep_bech32: 'drep',
    stake_addr: 'owner',
    signatures: [{ key: 'key', signature: 'proof', type: 'drep' as const }],
  };
  beforeAll(async () => {
    if (!(
      process.env.TIMELINE_TEST_DATABASE_URL ??
      process.env.METRICS_TEST_DATABASE_URL ??
      process.env.QUOTA_TEST_DB_URL
    ))
      throw new Error('Set TIMELINE_TEST_DATABASE_URL');
    db = await new DataSource({
      type: 'postgres',
      url:
        process.env.TIMELINE_TEST_DATABASE_URL ??
        process.env.METRICS_TEST_DATABASE_URL ??
        process.env.QUOTA_TEST_DB_URL,
      extra: { max: 1 },
    }).initialize();
    await db.query(`CREATE TEMP TABLE drep (id serial PRIMARY KEY,"deletedAt" timestamptz);
      CREATE TEMP TABLE signature (id serial PRIMARY KEY,"drepId" int,"voterId" text,drep_bech32 text,"stakeKey" text,"signatureKey" text,signature text,type text,"lastSignedIn" timestamptz);
      CREATE TEMP TABLE dreps (drep_id text PRIMARY KEY);
      CREATE TEMP TABLE drep_site_event (id bigserial,event_key text UNIQUE,event_type text,profile_id int,drep_id text,actor_signature_id int,actor_stake_key text,controller_id text,occurred_at timestamptz,source text,evidence_ref text);`);
    worker = new DrepClaimWorker(db);
  });
  beforeEach(async () => {
    await db.query('TRUNCATE drep,signature,drep_site_event RESTART IDENTITY');
  });
  afterAll(async () => {
    await db?.destroy();
  });
  it('writes exactly one durable claim on retry, with database occurrence time', async () => {
    const first = await worker.registerDrep(dto);
    const retry = await worker.registerDrep(dto);
    expect(retry.insertedDrep.id).toBe(first.insertedDrep.id);
    expect(retry.isUpdate).toBe(true);
    const events = await db.query<
      (Record<string, unknown> & { occurred_at: Date })[]
    >('SELECT * FROM drep_site_event');
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      event_key: 'profile-claim:1',
      actor_signature_id: 1,
      source: 'claim_writer',
    });
    expect(events[0].occurred_at).toBeInstanceOf(Date);
  });
  it('auto-claim uses the same idempotent writer and rejects transaction failures for Bull retry', async () => {
    const claim = {
      success: true,
      message: 'registered',
      isRegistered: true,
      stakeKey: 'owner',
      view: 'drep',
      signatureKey: 'key',
      signature: 'proof',
    };
    await worker.autoClaimDRep(claim);
    await worker.autoClaimDRep(claim);
    expect(await db.query('SELECT id FROM drep_site_event')).toHaveLength(1);
    await db.query('TRUNCATE drep,signature,drep_site_event RESTART IDENTITY');
    await db.query(
      `ALTER TABLE drep_site_event ADD CONSTRAINT reject_auto_claim CHECK (false) NOT VALID`,
    );
    try {
      await expect(worker.autoClaimDRep(claim)).rejects.toThrow();
    } finally {
      await db.query(
        'ALTER TABLE drep_site_event DROP CONSTRAINT reject_auto_claim',
      );
    }
    expect(await db.query('SELECT id FROM drep')).toHaveLength(0);
    expect(await db.query('SELECT id FROM drep_site_event')).toHaveLength(0);
    expect(
      await worker.autoClaimDRep({ ...claim, isRegistered: false }),
    ).toMatchObject({ success: false });
  });
  it('does not retry a claim another owner holds, and stamps a new auto-claim signature as signed in', async () => {
    const claim = {
      success: true,
      message: 'registered',
      isRegistered: true,
      stakeKey: 'owner',
      view: 'drep',
      signatureKey: 'key',
      signature: 'proof',
    };
    await worker.autoClaimDRep(claim);
    const [signature] = await db.query<{ lastSignedIn: Date | null }[]>(
      'SELECT "lastSignedIn" FROM signature',
    );
    // Notification fan-out skips signatures with no recent sign-in.
    expect(signature.lastSignedIn).toBeInstanceOf(Date);
    await expect(
      worker.autoClaimDRep({ ...claim, stakeKey: 'delegator' }),
    ).rejects.toBeInstanceOf(UnrecoverableError);
  });
  it('a failed event write rolls the whole operation back', async () => {
    await db.query(
      `ALTER TABLE drep_site_event ADD CONSTRAINT reject_event CHECK (false) NOT VALID`,
    );
    try {
      await expect(worker.registerDrep(dto)).rejects.toThrow();
      expect(await db.query('SELECT id FROM drep')).toHaveLength(0);
      expect(await db.query('SELECT id FROM signature')).toHaveLength(0);
    } finally {
      await db.query(
        'ALTER TABLE drep_site_event DROP CONSTRAINT reject_event',
      );
    }
  });
  it('rejects incomplete proof without producing an event', async () => {
    await expect(
      worker.registerDrep({ ...dto, signatures: [] }),
    ).rejects.toThrow();
    expect(await db.query('SELECT id FROM drep_site_event')).toHaveLength(0);
  });
});
