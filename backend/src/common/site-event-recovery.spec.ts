import { randomUUID } from 'node:crypto';
import 'reflect-metadata';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource, type QueryRunner } from 'typeorm';
import { AddSiteEventHistory1795991400000 } from '../migrations/1795991400000-AddSiteEventHistory';
import {
  describeRecoveryFailure,
  recoverSiteEvents,
  siteRecoveryManifest,
} from './site-event-recovery';

describe('evidence-only historical site recovery (PostgreSQL)', () => {
  const schema = `site_${randomUUID().replaceAll('-', '')}`;
  let db: DataSource;
  const manifest = {
    network: 'mainnet',
    evidenceSet: 'audit-1',
    sourceSha256: 'a'.repeat(64),
    approvalRef: 'review/receipt-1',
    claims: [
      {
        profileId: 1,
        drepId: 'drep',
        actorSignatureId: 2,
        actorStakeKey: 'owner',
        controllerId: 'controller',
        occurredAt: '2024-10-01T10:00:00Z',
        basis: 'completed_claim_audit',
        outcome: 'committed',
        evidenceRef: 'audit/record-1',
      },
    ],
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
    await db.query(
      `CREATE SCHEMA ${schema}; SET search_path TO ${schema},public`,
    );
    await new AddSiteEventHistory1795991400000().up({
      query: (sql: string) => db.query(sql),
    } as QueryRunner);
  });
  beforeEach(async () => {
    await db.query('TRUNCATE drep_site_event,site_event_recovery_checkpoint');
  });
  afterAll(async () => {
    if (db?.isInitialized) {
      await db.query(`DROP SCHEMA ${schema} CASCADE`);
      await db.destroy();
    }
  });
  it('resumes the same evidence set without duplicating events and keeps completeness blocked', async () => {
    await recoverSiteEvents(db, manifest, 'mainnet');
    expect(await recoverSiteEvents(db, manifest, 'mainnet')).toMatchObject({
      processed: 1,
      completeness: 'blocked',
    });
    expect(await db.query('SELECT id FROM drep_site_event')).toHaveLength(1);
    const [checkpoint] = await db.query<Record<string, unknown>[]>(
      'SELECT * FROM site_event_recovery_checkpoint',
    );
    expect(checkpoint).toMatchObject({
      last_event_key: 'profile-claim:1',
      processed: 1,
      completeness: 'blocked',
      network: 'mainnet',
      approval_ref: 'review/receipt-1',
    });
  });
  it.each([
    'profile_created_at',
    'row_updated_at',
    'current_claim_link',
    'attempt_log',
  ])('rejects unsupported date evidence %s', async (basis) => {
    await expect(
      recoverSiteEvents(
        db,
        { ...manifest, claims: [{ ...manifest.claims[0], basis }] },
        'mainnet',
      ),
    ).rejects.toThrow();
    expect(await db.query('SELECT id FROM drep_site_event')).toHaveLength(0);
  });
  it('rejects invalid/future timestamps, rejected attempts and wrong network', async () => {
    for (const change of [
      { occurredAt: 'not-a-date' },
      { occurredAt: '2999-01-01T00:00:00Z' },
      { outcome: 'rejected' },
    ]) {
      await expect(
        recoverSiteEvents(
          db,
          { ...manifest, claims: [{ ...manifest.claims[0], ...change }] },
          'mainnet',
        ),
      ).rejects.toThrow();
    }
    await expect(recoverSiteEvents(db, manifest, 'preview')).rejects.toThrow(
      'network',
    );
  });
  it('conflicting evidence rolls back a whole batch and never advances its checkpoint', async () => {
    await recoverSiteEvents(db, manifest, 'mainnet');
    const conflicting = {
      ...manifest,
      evidenceSet: 'audit-2',
      claims: [
        { ...manifest.claims[0], profileId: 3 },
        { ...manifest.claims[0], occurredAt: '2024-09-30T10:00:00Z' },
      ],
    };
    await expect(recoverSiteEvents(db, conflicting, 'mainnet')).rejects.toThrow(
      'Conflicting',
    );
    expect(await db.query('SELECT id FROM drep_site_event')).toHaveLength(1);
    expect(
      await db.query('SELECT * FROM site_event_recovery_checkpoint'),
    ).toHaveLength(1);
    await expect(
      recoverSiteEvents(db, { ...manifest, approvalRef: 'changed' }, 'mainnet'),
    ).rejects.toThrow('changed');
  });
  it('tells the operator why an import failed without echoing evidence values', async () => {
    const wrongNetwork = await recoverSiteEvents(db, manifest, 'preview').catch(
      (error: unknown) => error,
    );
    expect(describeRecoveryFailure(wrongNetwork)).toBe(
      'Recovery network mismatch',
    );
    const invalid = siteRecoveryManifest.safeParse({
      ...manifest,
      claims: [{ ...manifest.claims[0], actorStakeKey: '' }],
    });
    expect(invalid.success).toBe(false);
    const reason = describeRecoveryFailure(invalid.error);
    expect(reason).toBe('Invalid manifest at claims.0.actorStakeKey');
    expect(reason).not.toContain('owner');
  });
  it('migration down/up is reversible on the dedicated schema', async () => {
    const migration = new AddSiteEventHistory1795991400000();
    const runner = { query: (sql: string) => db.query(sql) } as QueryRunner;
    await migration.down(runner);
    await migration.up(runner);
    expect(await recoverSiteEvents(db, manifest, 'mainnet')).toMatchObject({
      processed: 1,
    });
  });
});
