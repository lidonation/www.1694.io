import {
  DRep as ChainDRep,
  Ed25519KeyHash,
} from '@emurgo/cardano-serialization-lib-nodejs';
import { randomUUID } from 'node:crypto';
import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { DrepService } from './drep.service';
import { DRepRepository } from '../repository/voltaire/dRep.repository';
import { AddSiteEventHistory1795991400000 } from '../migrations/1795991400000-AddSiteEventHistory';
import type { QueryRunner } from 'typeorm';
import { claimSiteProfile, SiteClaimRejectedError } from '../common/site-claim';

// Isolated schema, not production credentials. Mandatory like existing SQL suites.
describe('production site claim writer (PostgreSQL)', () => {
  const schema = `site_${randomUUID().replaceAll('-', '')}`;
  let db: DataSource;
  let service: DrepService;
  const input = {
    voter_id: 'drep-test',
    drep_bech32: 'drep-test',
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
    await db.query(`CREATE TEMP TABLE drep (id serial PRIMARY KEY,"createdAt" timestamptz DEFAULT now(),"updatedAt" timestamptz DEFAULT now(),"deletedAt" timestamptz);
      CREATE TEMP TABLE signature (id serial PRIMARY KEY,"drepId" int,"voterId" text,drep_bech32 text,"stakeKey" text,"signatureKey" text,signature text,type text,"lastSignedIn" timestamptz);
      CREATE TEMP TABLE dreps (drep_id text PRIMARY KEY);
      CREATE SCHEMA ${schema};
      SET search_path TO pg_temp,${schema},public;`);
    await new AddSiteEventHistory1795991400000().up({
      query: (sql: string) => db.query(sql),
    } as QueryRunner);
    const repository = Object.assign(Object.create(DRepRepository.prototype), {
      voltaireDb: db,
    }) as DRepRepository;
    service = Object.assign(Object.create(DrepService.prototype), {
      drepRepository: repository,
    }) as DrepService;
  });
  beforeEach(async () => {
    await db.query(
      'TRUNCATE drep,signature,dreps,drep_site_event RESTART IDENTITY',
    );
  });
  afterAll(async () => {
    if (db?.isInitialized) {
      await db.query(`DROP SCHEMA ${schema} CASCADE`);
      await db.destroy();
    }
  });

  it('API writer commits one dated site event, and retries create no duplicates or orphan profile', async () => {
    const before = Date.now();
    await service.registerDrep(input);
    await service.registerDrep(input);
    const events = await db.query<
      (Record<string, unknown> & { occurred_at: Date })[]
    >('SELECT * FROM drep_site_event');
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      event_key: 'profile-claim:1',
      drep_id: 'drep-test',
      actor_signature_id: 1,
      source: 'claim_writer',
    });
    expect(new Date(events[0].occurred_at).getTime()).toBeGreaterThanOrEqual(
      before - 1000,
    );
    expect(await db.query('SELECT id FROM drep')).toHaveLength(1);
    expect(await db.query('SELECT id FROM signature')).toHaveLength(1);
  });
  it('an event failure rolls back profile and signature writes', async () => {
    await db.query(
      `ALTER TABLE drep_site_event ADD CONSTRAINT reject_claim CHECK (drep_id<>'drep-test')`,
    );
    try {
      await expect(service.registerDrep(input)).rejects.toThrow();
      expect(await db.query('SELECT id FROM drep')).toHaveLength(0);
      expect(await db.query('SELECT id FROM signature')).toHaveLength(0);
    } finally {
      await db.query(
        'ALTER TABLE drep_site_event DROP CONSTRAINT reject_claim',
      );
    }
  });
  it('rejected proof and conflicting ownership write no completed event', async () => {
    await expect(
      claimSiteProfile(db, { ...input, signatures: [] }),
    ).rejects.toThrow();
    await service.registerDrep(input);
    await expect(
      service.registerDrep({ ...input, stake_addr: 'intruder' }),
    ).rejects.toThrow();
    expect(await db.query('SELECT id FROM drep_site_event')).toHaveLength(1);
  });
  it('an existing undated legacy claim is not manufactured on retry', async () => {
    await db.query(
      `INSERT INTO drep DEFAULT VALUES; INSERT INTO signature ("drepId","stakeKey","voterId",drep_bech32) VALUES (1,'owner','drep-test','drep-test')`,
    );
    await service.registerDrep(input);
    expect(await db.query('SELECT id FROM drep_site_event')).toHaveLength(0);
    expect(await db.query('SELECT id FROM drep')).toHaveLength(1);
  });
  it('serializes simultaneous API/queue-style retries on independent database connections', async () => {
    const raceSchema = `race_${randomUUID().replaceAll('-', '')}`;
    await db.query(`CREATE SCHEMA ${raceSchema};
      CREATE TABLE ${raceSchema}.drep (id serial PRIMARY KEY,"deletedAt" timestamptz);
      CREATE TABLE ${raceSchema}.signature (id serial PRIMARY KEY,"drepId" int,"voterId" text,drep_bech32 text,"stakeKey" text,"signatureKey" text,signature text,type text,"lastSignedIn" timestamptz);
      CREATE TABLE ${raceSchema}.dreps (drep_id text PRIMARY KEY);
      CREATE TABLE ${raceSchema}.drep_site_event (event_key text UNIQUE,event_type text,profile_id int,drep_id text,actor_signature_id int,actor_stake_key text,controller_id text,occurred_at timestamptz,source text,evidence_ref text)`);
    const race = await new DataSource({
      type: 'postgres',
      url:
        process.env.TIMELINE_TEST_DATABASE_URL ??
        process.env.METRICS_TEST_DATABASE_URL ??
        process.env.QUOTA_TEST_DB_URL,
      extra: { max: 2, options: `-c search_path=${raceSchema}` },
    }).initialize();
    try {
      const [a, b] = await Promise.all([
        claimSiteProfile(race, input),
        claimSiteProfile(race, input),
      ]);
      expect(a.profileId).toBe(b.profileId);
      expect([a.created, b.created].filter(Boolean)).toHaveLength(1);
      expect(await race.query('SELECT * FROM drep_site_event')).toHaveLength(1);
      expect(await race.query('SELECT * FROM drep')).toHaveLength(1);
    } finally {
      await race.destroy();
      await db.query(`DROP SCHEMA ${raceSchema} CASCADE`);
    }
  });
  it('allows one controller to claim distinct profiles without relinking its prior claim', async () => {
    await service.registerDrep(input);
    await service.registerDrep({ ...input, drep_bech32: 'another-profile' });
    const signatures = await db.query<{ drepId: number }[]>(
      'SELECT "drepId" FROM signature ORDER BY id',
    );
    expect(signatures.map((s: { drepId: number }) => s.drepId)).toEqual([1, 2]);
    expect(await db.query('SELECT * FROM drep_site_event')).toHaveLength(2);
  });
  it('API and queue retries of CIP-105/CIP-129 aliases retain one claim identity', async () => {
    const drep = ChainDRep.new_key_hash(
      Ed25519KeyHash.from_hex('ab'.repeat(28)),
    );
    const first = { ...input, drep_bech32: drep.to_bech32(false) };
    const second = { ...input, drep_bech32: drep.to_bech32(true) };
    await service.registerDrep(first);
    await service.registerDrep(second);
    expect(await db.query('SELECT id FROM drep')).toHaveLength(1);
    expect(await db.query('SELECT * FROM drep_site_event')).toHaveLength(1);
  });
  it('records the claim under the chain form of the DRep ID, keeping the submitted controller', async () => {
    const drep = ChainDRep.new_key_hash(
      Ed25519KeyHash.from_hex('ef'.repeat(28)),
    );
    await db.query('INSERT INTO dreps VALUES ($1)', [drep.to_bech32(true)]);
    await service.registerDrep({
      ...input,
      voter_id: drep.to_bech32(false),
      drep_bech32: drep.to_bech32(false),
    });
    const [event] = await db.query<Record<string, unknown>[]>(
      'SELECT drep_id,controller_id FROM drep_site_event',
    );
    expect(event).toEqual({
      drep_id: drep.to_bech32(true),
      controller_id: drep.to_bech32(false),
    });
  });
  it('marks rejected proofs and ownership conflicts as permanent, and stamps a new signature as signed in', async () => {
    await expect(
      claimSiteProfile(db, { ...input, signatures: [] }),
    ).rejects.toBeInstanceOf(SiteClaimRejectedError);
    await claimSiteProfile(db, input);
    await expect(
      claimSiteProfile(db, { ...input, stake_addr: 'intruder' }),
    ).rejects.toBeInstanceOf(SiteClaimRejectedError);
    const [signature] = await db.query<{ lastSignedIn: Date | null }[]>(
      'SELECT "lastSignedIn" FROM signature',
    );
    expect(signature.lastSignedIn).toBeInstanceOf(Date);
  });
  it('retains actor attribution after session/signature and profile removal', async () => {
    await service.registerDrep(input);
    await db.query('DELETE FROM signature; DELETE FROM drep');
    const [event] = await db.query<Record<string, unknown>[]>(
      'SELECT * FROM drep_site_event',
    );
    expect(event).toMatchObject({
      actor_signature_id: 1,
      actor_stake_key: 'owner',
      controller_id: 'drep-test',
      drep_id: 'drep-test',
    });
  });
  it('the independently deployed queue and API use identical transaction logic', () => {
    expect(
      readFileSync('../queue-backend/src/common/site-claim.ts', 'utf8'),
    ).toBe(readFileSync('src/common/site-claim.ts', 'utf8'));
  });
});
