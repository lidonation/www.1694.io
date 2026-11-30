import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource } from 'typeorm';
import { bech32 } from 'bech32';
import { snapshotDrepAlias } from './delegator-stake.sql';
import { prepareTimelineDatabase } from '../../test/fixtures/timeline-database';
import { TimelineSourceCoverage1796030000000 } from '../migrations/1796030000000-TimelineSourceCoverage';
import {
  reconcileTimelineCoverage,
  type CoverageManifest,
} from './timeline-reconciliation';

const url = process.env.METRICS_TEST_DATABASE_URL;
describe.skipIf(!url)('coverage markers and source work on PostgreSQL', () => {
  let db: DataSource;
  let cleanup: () => Promise<void>;
  const manifest = (): CoverageManifest => ({
    version: 1,
    network: 'preview',
    drepId: 'drep',
    source: 'profile_claim',
    from: {
      epoch: 10,
      slot: '100',
      hash: 'a'.repeat(64),
      time: '2026-01-01T00:00:00Z',
    },
    through: {
      epoch: 20,
      slot: '200',
      hash: 'b'.repeat(64),
      time: '2026-01-02T00:00:00Z',
    },
    rangeBasis: 'first_registration',
    sourceRevision: 'fixture-export-v1',
    sourceSha256: 'c'.repeat(64),
    approvalRef: 'isolated-fixture-only',
    backfillState: 'complete',
    pagesComplete: true,
    unresolvedFailures: [],
    successfulAt: '2026-01-02T01:00:00Z',
    expectedCount: 1,
    records: [
      {
        identity: 'profile-claim:1',
        fact: {
          profileId: 1,
          drepId: 'drep',
          occurredAt: '2026-01-01T01:00:00.000000Z',
          source: 'audit_recovery',
          evidenceRef: 'fixture:1',
          actorSignatureId: 1,
          actorStakeKey: 'fixture-stake',
          controllerId: 'fixture-controller',
        },
      },
    ],
  });
  const reconcile = (m = manifest()) =>
    reconcileTimelineCoverage(db, m, 'preview');
  const state = async () =>
    await db.query<{ state: string; verified_count: number }[]>(
      'SELECT state,verified_count FROM timeline_source_coverage',
    );
  beforeAll(async () => {
    db = await new DataSource({
      type: 'postgres',
      url,
      extra: { max: 1 },
    }).initialize();
    cleanup = await prepareTimelineDatabase(db);
    await db.query(`INSERT INTO dreps VALUES('drep','',NULL);
      INSERT INTO drep_site_event(event_key,profile_id,drep_id,occurred_at,source,evidence_ref,actor_signature_id,actor_stake_key,controller_id)
      VALUES('profile-claim:1',1,'drep','2026-01-01T01:00:00Z','audit_recovery','fixture:1',1,'fixture-stake','fixture-controller')`);
  });
  afterAll(async () => {
    await cleanup?.();
    if (db?.isInitialized) await db.destroy();
  });
  it('commits verified identities and the successful-source marker together, and replays idempotently', async () => {
    expect(await reconcile()).toMatchObject({ state: 'verified', count: 1 });
    expect(await reconcile()).toMatchObject({ state: 'verified', count: 1 });
    expect(await state()).toEqual([{ state: 'verified', verified_count: 1 }]);
    expect(
      (
        await db.query<{ successful_at: Date }[]>(
          'SELECT successful_at FROM timeline_source_coverage',
        )
      )[0].successful_at.toISOString(),
    ).toBe('2026-01-02T01:00:00.000Z');
  });
  it('revokes before commit when a required event is removed, and repairs only after reconciliation', async () => {
    await db.query(
      "DELETE FROM drep_site_event WHERE event_key='profile-claim:1'",
    );
    expect(await state()).toEqual([{ state: 'revoked', verified_count: 1 }]);
    expect(await reconcile()).toMatchObject({ state: 'revoked' });
    await db.query(`INSERT INTO drep_site_event(event_key,profile_id,drep_id,occurred_at,source,evidence_ref,actor_signature_id,actor_stake_key,controller_id)
      VALUES('profile-claim:1',1,'drep','2026-01-01T01:00:00Z','audit_recovery','fixture:1',1,'fixture-stake','fixture-controller')`);
    expect((await state())[0].state).toBe('revoked');
    expect(await reconcile()).toMatchObject({ state: 'verified' });
  });
  it('rejects unfinished pages, unresolved provenance, mismatched counts and wrong networks', async () => {
    for (const patch of [
      { pagesComplete: false },
      { unresolvedFailures: ['timestamp'] },
      { expectedCount: 2 },
      { through: { ...manifest().through, slot: '9223372036854775808' } },
    ])
      await expect(
        reconcileTimelineCoverage(db, { ...manifest(), ...patch }, 'preview'),
      ).rejects.toThrow();
    await expect(
      reconcileTimelineCoverage(db, manifest(), 'mainnet'),
    ).rejects.toThrow('network');
  });
  it('blocks canonical chain and historical note sign-off instead of inventing missing evidence', async () => {
    for (const source of ['registration', 'note_publication'] as const)
      expect(await reconcile({ ...manifest(), source })).toMatchObject({
        state: 'blocked',
        reason: 'source_contract_unavailable',
      });
  });
  it('rejects receipt regression even if the request timestamp is newer', async () => {
    expect(
      await reconcile({
        ...manifest(),
        through: { ...manifest().through, slot: '199' },
        successfulAt: '2026-01-02T02:00:00Z',
      }),
    ).toMatchObject({ state: 'revoked', reason: 'receipt_regression' });
    expect(await reconcile()).toMatchObject({ state: 'verified' });
  });
  it('does not leak or invalidate coverage on restricted/deleted note activity', async () => {
    const before = await db.query<Record<string, unknown>[]>(
      'SELECT * FROM timeline_source_coverage',
    );
    await db.query(`INSERT INTO note(id,"drepId",title,visibility,"createdAt") VALUES(9,1,'restricted','myself',now());
      UPDATE note SET "deletedAt"=now() WHERE id=9; DELETE FROM note WHERE id=9`);
    expect(
      await db.query<Record<string, unknown>[]>(
        'SELECT * FROM timeline_source_coverage',
      ),
    ).toEqual(before);
  });
  it('revokes alias/proposal identity changes but not descriptive detail updates', async () => {
    await reconcile();
    await db.query(
      `UPDATE dreps SET metadata='{"title":"description only"}' WHERE drep_id='drep'`,
    );
    expect((await state())[0].state).toBe('verified');
    await db.query(`UPDATE dreps SET hex='new-identity' WHERE drep_id='drep'`);
    expect((await state())[0].state).toBe('revoked');
    expect(await reconcile()).toMatchObject({ state: 'verified' });
  });
  it('cannot commit a success marker after an interrupted verification transaction', async () => {
    const before = await db.query<Record<string, unknown>[]>(
      'SELECT * FROM timeline_source_coverage',
    );
    await db.query(`CREATE FUNCTION reject_coverage_write() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'interrupted'; END $$;
      CREATE TRIGGER reject_coverage BEFORE INSERT OR UPDATE ON timeline_source_coverage FOR EACH ROW EXECUTE FUNCTION reject_coverage_write()`);
    await expect(reconcile()).rejects.toThrow('interrupted');
    await db.query(
      'DROP TRIGGER reject_coverage ON timeline_source_coverage; DROP FUNCTION reject_coverage_write()',
    );
    expect(
      await db.query<Record<string, unknown>[]>(
        'SELECT * FROM timeline_source_coverage',
      ),
    ).toEqual(before);
    expect(await reconcile()).toMatchObject({ state: 'verified' });
  });
  it('rejects residual unplaced votes and incomplete predecessor stake boundaries', async () => {
    await db.query(
      "INSERT INTO proposal_votes(voter,voter_role,proposal_id) VALUES('drep','drep','p')",
    );
    const empty = { ...manifest(), records: [], expectedCount: 0 };
    expect(await reconcile({ ...empty, source: 'votes' })).toMatchObject({
      state: 'revoked',
    });
    expect(
      await reconcile({ ...empty, source: 'stake_changes' }),
    ).toMatchObject({ state: 'revoked' });
  });
  it('rejects unfinished chain work, duplicates, and orphan votes; optional titles are not coverage', async () => {
    await db.query(`INSERT INTO drep_timeline_event(id,drep_id) VALUES(99,'drep');
      INSERT INTO timeline_event_gap(event_id,reason) VALUES(99,'processing')`);
    expect(await reconcile()).toMatchObject({ state: 'revoked' });
    await db.query('DELETE FROM timeline_event_gap; TRUNCATE proposal_votes');
    await db.query(`INSERT INTO proposals(id,tx_hash) VALUES('p',repeat('e',64));
      INSERT INTO proposal_votes(voter,voter_role,proposal_id,vote,block_time,vote_epoch,block_slot,tx_hash,tx_index)
      VALUES('drep','drep','p','Yes','2026-01-01T01:00:00Z',10,150,repeat('f',64),0)`);
    const votes: CoverageManifest = {
      ...manifest(),
      source: 'votes',
      records: [
        {
          identity: 'f'.repeat(64) + ':p:0',
          fact: {
            proposalId: 'p',
            vote: 'yes',
            epoch: 10,
            slot: '150',
            txIndex: 0,
            occurredAt: '2026-01-01T01:00:00.000000Z',
          },
        },
      ],
    };
    expect(await reconcile(votes)).toMatchObject({ state: 'verified' });
    await db.query(`INSERT INTO proposal_votes(voter,voter_role,proposal_id,vote,block_time,vote_epoch,block_slot,tx_hash,tx_index)
      SELECT voter,voter_role,proposal_id,vote,block_time,vote_epoch,block_slot,tx_hash,tx_index FROM proposal_votes`);
    expect(await reconcile(votes)).toMatchObject({ state: 'revoked' });
    await db.query('TRUNCATE proposal_votes; DELETE FROM proposals');
  });
  it('reconciles complete stake boundaries and revokes an invalidated predecessor', async () => {
    await db.query(`INSERT INTO delegator_stake_epochs(network,drep_id,epoch_no,boundary_time,boundary_slot,block_hash,
      source,source_revision,evidence_ref,digest,expected_members,expected_total_lovelace,complete)
      VALUES('preview','drep',9,'2025-12-31',90,repeat('a',64),'fixture','fixture-revision','fixture',repeat('d',64),0,0,true),
      ('preview','drep',10,'2026-01-01',150,repeat('b',64),'fixture','fixture-revision','fixture',repeat('d',64),0,0,true)`);
    const stake: CoverageManifest = {
      ...manifest(),
      source: 'stake_changes',
      through: { ...manifest().through, epoch: 10 },
      expectedCount: 2,
      records: [9, 10].map((epoch) => ({
        identity: 'boundary:' + epoch,
        fact: {
          slot: epoch === 9 ? '90' : '150',
          hash: (epoch === 9 ? 'a' : 'b').repeat(64),
          digest: 'd'.repeat(64),
          revision: 'fixture-revision',
          members: 0,
          total: '0',
        },
      })),
    };
    expect(await reconcile(stake)).toMatchObject({
      state: 'verified',
      count: 2,
    });
    await db.query(
      `UPDATE delegator_stake_epochs SET complete=false WHERE epoch_no=9`,
    );
    expect(await reconcile(stake)).toMatchObject({ state: 'revoked' });
    await db.query(
      'TRUNCATE delegator_stake_change_events,delegator_stake_epoch_members,delegator_stake_epochs',
    );
  });
  it('keeps one receipt per target across legacy/canonical aliases and rejects cross-alias regression', async () => {
    const hex = '07'.repeat(28);
    const legacy = bech32.encode(
      'drep',
      bech32.toWords(Buffer.from(hex, 'hex')),
    );
    const canonical = snapshotDrepAlias(legacy);
    expect(canonical).not.toBe(legacy);
    await db.query('INSERT INTO dreps VALUES($1,$2,NULL)', [legacy, hex]);
    await db.query(
      `INSERT INTO drep_site_event(event_key,profile_id,drep_id,occurred_at,source,evidence_ref,actor_signature_id,actor_stake_key,controller_id)
      VALUES('profile-claim:alias',1,$1,'2026-01-01T01:00:00Z','audit_recovery','fixture:1',1,'fixture-stake','fixture-controller')`,
      [legacy],
    );
    const base = manifest();
    const aliased = (
      drepId: string,
      successfulAt: string,
    ): CoverageManifest => ({
      ...base,
      drepId,
      successfulAt,
      records: [
        {
          identity: 'profile-claim:alias',
          fact: { ...base.records[0].fact, drepId: legacy },
        },
      ],
    });
    const receipts = () =>
      db.query<{ drep_id: string; state: string }[]>(
        `SELECT drep_id,state FROM timeline_source_coverage WHERE drep_id = ANY($1::text[])`,
        [[legacy, canonical]],
      );
    expect(
      await reconcile(aliased(legacy, '2026-01-02T01:00:00Z')),
    ).toMatchObject({ state: 'verified' });
    expect(
      await reconcile(aliased(canonical, '2026-01-02T02:00:00Z')),
    ).toMatchObject({ state: 'verified' });
    expect(await receipts()).toEqual([
      { drep_id: canonical, state: 'verified' },
    ]);
    expect(
      await reconcile(aliased(legacy, '2026-01-02T01:00:00Z')),
    ).toMatchObject({
      state: 'revoked',
      reason: 'receipt_regression',
    });
    expect(await receipts()).toEqual([
      { drep_id: canonical, state: 'revoked' },
    ]);
    await db.query(
      'DELETE FROM timeline_source_coverage WHERE drep_id = ANY($1::text[])',
      [[legacy, canonical]],
    );
    await db.query(
      "DELETE FROM drep_site_event WHERE event_key='profile-claim:alias'",
    );
    await db.query('DELETE FROM dreps WHERE drep_id=$1', [legacy]);
  });
  it('revokes on source rollback/truncation and migration up/down is reversible', async () => {
    await reconcile();
    await db.query('TRUNCATE proposal_votes');
    expect((await state())[0].state).toBe('revoked');
    const runner = db.createQueryRunner();
    await new TimelineSourceCoverage1796030000000().down(runner);
    await new TimelineSourceCoverage1796030000000().up(runner);
    await runner.release();
    expect(await state()).toEqual([]);
  });
});
