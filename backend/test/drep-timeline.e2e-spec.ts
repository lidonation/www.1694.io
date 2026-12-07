import { GovernanceSessionService } from 'src/auth/governance-session.service';
import { DrepMatchService } from 'src/drep/drep-match.service';
import { ClaimService } from '../src/drep/claim.service';
import { TimelineFiguresRevision1796013000000 } from '../src/migrations/1796013000000-TimelineFiguresRevision';
import { loadTimelineFigures } from '../src/governance/timeline-figures';
import { prepareTimelineDatabase } from './fixtures/timeline-database';
import type { TimelineFiguresResponse } from '../src/common/drep-timeline.contract';

import type { loadDRepTimeline } from '../src/governance/drep-timeline';
import {
  STAKE_CHANGE_MIN_ADA,
  STAKE_CHANGE_MIN_PERCENT,
} from '../src/common/drep-timeline.contract';
import type {
  DRepTimelineEntry,
  TimelineSummary,
} from '../src/common/drep-timeline.types';
type TimelinePage = Awaited<ReturnType<typeof loadDRepTimeline>>;
const page = (response: { body: unknown }): TimelinePage =>
  response.body as TimelinePage;
import 'reflect-metadata';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { INestApplication, Logger } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import {
  DRep as ChainDRep,
  Ed25519KeyHash,
  ScriptHash,
} from '@emurgo/cardano-serialization-lib-nodejs';
import request from 'supertest';
import { gatewayAtEpoch, useGatewayNetwork } from './helpers/gateway-tip';
import type { Server } from 'node:http';
import { DrepController } from '../src/drep/drep.controller';
import { DrepService } from '../src/drep/drep.service';
import { GovernanceService } from '../src/governance/governance.service';
import { VoterService } from '../src/voter/voter.service';
import { MiscellaneousService } from '../src/miscellaneous/miscellaneous.service';
import { BlockfrostService } from '../src/blockfrost/blockfrost.service';
import { JwtStrategy } from '../src/auth/strategies/jwt.strategy';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import { Signature } from '../src/entities/signatures.entity';
import { Drep } from '../src/entities/drep.entity';
import { resolveNoteVisibility } from '../src/note/note-visibility';
import { claimSiteProfile } from '../src/common/site-claim';
import { TIMELINE_FIGURES_SQL } from '../src/governance/drep-timeline.sql';

/** Mandatory dedicated URL; one pooled connection gives every test private TEMP tables. */
describe('DRep timeline: PostgreSQL and real optional session over HTTP', () => {
  let db: DataSource;
  let cleanupDatabase: () => Promise<void>;
  let app: INestApplication;
  const epochMs = 86_400_000;
  const timestamp = (epoch: number, offset = 0) =>
    new Date(epoch * epochMs + offset).toISOString();
  const jwt = new JwtService({ secret: 'timeline-test-only-secret' });
  const cookie = (id: number, stakeKey: string) =>
    `${SESSION_COOKIE}=${jwt.sign({ sub: id, stakeKey, loginMethod: 'hot_wallet', browserWalletChallengeVerified: true }, { expiresIn: '1h' })}`;
  const http = () => request(app.getHttpServer() as Server);
  const get = (
    query: Record<string, unknown> = {},
    session?: string,
    id = 'drep',
  ) => {
    const call = http().get(`/dreps/${id}/activity`).query(query);
    return session ? call.set('Cookie', session) : call;
  };
  const figures = async (
    id = 'drep',
    session?: string,
  ): Promise<TimelineFiguresResponse> => {
    const call = http().get(`/dreps/${id}/activity/figures`);
    const response = await (
      session ? call.set('Cookie', session) : call
    ).expect(200);
    expect(response.headers['cache-control']).toBe('public, no-cache');
    return response.body as TimelineFiguresResponse;
  };
  const flatten = (body: TimelinePage): DRepTimelineEntry[] =>
    body.epochs.flatMap((epoch) =>
      epoch.items.flatMap((entry) =>
        entry.type === 'bundled_delegations' ? (entry.items ?? []) : [entry],
      ),
    );
  beforeAll(async () => {
    if (!process.env.TIMELINE_TEST_DATABASE_URL)
      throw new Error(
        'Set TIMELINE_TEST_DATABASE_URL to an isolated PostgreSQL database',
      );
    db = await new DataSource({
      type: 'postgres',
      url: process.env.TIMELINE_TEST_DATABASE_URL,
      entities: [Signature, Drep],
      extra: { max: 1 },
    }).initialize();
    cleanupDatabase = await prepareTimelineDatabase(db);
  });
  beforeEach(async () => {
    useGatewayNetwork();
    vi.stubEnv('DREP_SNAPSHOT_NETWORK', 'preview');
    await db.query(`TRUNCATE delegator_stake_change_events,delegator_stake_epoch_members,delegator_stake_epochs,drep_site_event,dreps,drep,signature,drep_delegators,note,proposals,proposal_metadata,proposal_votes,drep_timeline_event,sync_state;
      INSERT INTO drep (id) VALUES (1);
      INSERT INTO dreps VALUES ('drep','',null),('other','','{"json_metadata":{"body":{"givenName":{"@value":"Other DRep"}}}}');
      INSERT INTO signature (id,"drepId","voterId",drep_bech32,"stakeKey") VALUES (1,1,'drep','drep','owner'),(2,null,null,null,'follower'),(3,null,null,null,'elsewhere');
      INSERT INTO drep_delegators VALUES ('drep','follower',now()),('other','elsewhere',now());
      INSERT INTO note (id,"drepId",title,content,visibility,"createdAt","updatedAt") VALUES
       (1,1,'Public','<p>First line</p>'||repeat('x',500),'everyone','${timestamp(607)}','${timestamp(609)}'),
       (2,1,'Follower secret','private audience','delegators','${timestamp(600)}','${timestamp(600)}'),
       (3,1,'Owner secret','private audience','myself','${timestamp(600)}','${timestamp(600)}'),
       (4,1,'Draft secret','private audience','draft','${timestamp(600)}','${timestamp(600)}');
      INSERT INTO drep_timeline_event (event_type,timestamp,epoch,slot,tx_hash,drep_id,metadata) VALUES ('registration','${timestamp(600)}',600,1,'register','drep','{}');
    `);
    const chain = gatewayAtEpoch(609) as unknown as BlockfrostService;
    const config = new ConfigService({
      JWT_SECRET: 'timeline-test-only-secret',
      CARDANO_EPOCH_ANCHOR_MS: '0',
    });
    const governance = new GovernanceService(db, config, chain);
    const service = new DrepService(
      undefined!,
      governance,
      undefined!,
      undefined!,
      undefined!,
      undefined!,
      undefined!,
      undefined!,
      chain,
      undefined!,
      undefined!,
      undefined!,
    );
    const module = await Test.createTestingModule({
      controllers: [DrepController],
      providers: [
        { provide: DrepService, useValue: service },
        { provide: ClaimService, useValue: {} },
        { provide: GovernanceSessionService, useValue: {} },
        { provide: DrepMatchService, useValue: {} },
        { provide: VoterService, useValue: {} },
        { provide: MiscellaneousService, useValue: {} },
        { provide: ConfigService, useValue: config },
        { provide: getDataSourceToken('default'), useValue: db },
        JwtStrategy,
      ],
    }).compile();
    app = module.createNestApplication({ logger: false });
    await app.init();
  });
  afterAll(async () => {
    await app?.close();
    await cleanupDatabase?.();

    await db?.destroy();
  });
  // Close each app before a new strategy is registered against the same TEMP data.
  afterEach(async () => {
    vi.unstubAllEnvs();
    await app?.close();
  });

  it('filters restricted notes before counts/pages using only the signed session; no full content', async () => {
    const anonymous = await get({ filterValues: 'note', minItems: 1 }).expect(
      200,
    );
    expect(anonymous.headers['cache-control']).toBe('private, no-store');
    expect(anonymous.headers.vary).toContain('Cookie');
    expect(page(anonymous).matchingEventCount).toBe(1);
    const notes = flatten(page(anonymous));
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({
      title: 'Public',
      origin: '1694.io',
      visibility: 'everyone',
      txHash: null,
    });
    expect(notes[0]).not.toHaveProperty('content');
    expect(notes[0].preview.length).toBeLessThanOrEqual(280);
    for (const reader of ['owner', 'follower']) {
      const forged = await get({
        filterValues: 'note',
        stakeKey: reader,
        stakeKeyBech32: reader,
      }).expect(200);
      expect(page(forged).matchingEventCount).toBe(1);
      expect(JSON.stringify(page(forged))).not.toContain('secret');
    }
    for (const [id, key, expected] of [
      [1, 'owner', 3],
      [2, 'follower', 2],
      [3, 'elsewhere', 1],
    ] as const) {
      const answer = await get(
        { filterValues: 'note' },
        cookie(id, key),
      ).expect(200);
      expect(page(answer).matchingEventCount).toBe(expected);
      expect(flatten(page(answer))).toHaveLength(expected);
    }
    const older = await get({ filterValues: 'note', cursor: '600' }).expect(
      200,
    );
    expect(JSON.stringify(older.body)).not.toContain('secret');
  });
  it('treats a stale or forged session cookie as an anonymous reader instead of failing the public read', async () => {
    const forged = `${SESSION_COOKIE}=${new JwtService({ secret: 'other-secret' }).sign({ sub: 1, stakeKey: 'owner', loginMethod: 'hot_wallet', browserWalletChallengeVerified: true })}`;
    for (const session of [
      cookie(99, 'removed'),
      cookie(1, 'not-owner'),
      forged,
    ]) {
      const answer = await get({ filterValues: 'note' }, session).expect(200);
      expect(page(answer).matchingEventCount).toBe(1);
      expect(JSON.stringify(answer.body)).not.toContain('secret');
    }
  });
  it('loads twenty raw events across quiet epochs; stable adjacent bidirectional epoch cursors', async () => {
    await db.query(
      `INSERT INTO proposal_votes (proposal_id,voter,voter_role,vote,block_time,vote_epoch,tx_hash) SELECT 'action-'||g,'drep','drep','yes',$1,604,'vote-'||g FROM generate_series(1,30) g`,
      [timestamp(604)],
    );
    const first = page(await get().expect(200));
    expect(first).toMatchObject({
      firstEpoch: 609,
      lastEpoch: 604,
      nextCursor: '603',
      prevCursor: null,
      registrationEpoch: 600,
    });
    expect(
      flatten(first).filter((entry) => entry.type === 'voting_activity'),
    ).toHaveLength(30);
    expect(first.emptyEpochs).toContain(608);
    expect(page(await get({ cursor: '609' }).expect(200)).epochs).toEqual(
      first.epochs,
    );
    const older = page(await get({ cursor: first.nextCursor }).expect(200));
    expect(older).toMatchObject({
      firstEpoch: 603,
      lastEpoch: 600,
      nextCursor: null,
    });
    const newer = page(
      await get({ cursor: '604', loadDirection: 'newer' }).expect(200),
    );
    expect(newer).toMatchObject({ firstEpoch: 604, lastEpoch: 604 });
    const clamped = page(await get({ cursor: '1' }).expect(200));
    expect(clamped).toMatchObject({
      firstEpoch: 600,
      lastEpoch: 600,
      nextCursor: null,
    });
    for (const cursor of [
      'garbage',
      '610',
      '1700000000000',
      '',
      '604_bad',
      'undefined',
    ])
      await get({ cursor }).expect(400);
  });
  it('distinguishes empty from no matches without leaking hidden notes', async () => {
    expect(
      page(await get({ filterValues: 'voting_activity' }).expect(200)),
    ).toMatchObject({ hasActivity: true, matchingEventCount: 0 });
    const unknown = page(await get({}, undefined, 'empty').expect(200));
    expect(unknown).toMatchObject({
      hasActivity: false,
      matchingEventCount: 0,
      registrationEpoch: null,
      recordStartEpoch: null,
      nextCursor: null,
    });
    await db.query(
      `DELETE FROM drep_timeline_event; DELETE FROM note WHERE visibility='everyone'`,
    );
    expect(page(await get().expect(200))).toMatchObject({
      hasActivity: false,
      matchingEventCount: 0,
    });
  });
  it('returns action status and the vote transaction anchor, no duplicate source vote or rationale body', async () => {
    await db.query(`INSERT INTO proposals VALUES ('a','action-tx','info_action',610,null,null,null,null);
      INSERT INTO proposal_metadata VALUES ('a','proposal-anchor','{"body":{"title":"Action title","rationale":"not the vote rationale"}}');
      INSERT INTO proposal_votes (proposal_id,voter,voter_role,vote,block_time,vote_epoch,tx_hash,anchor_url,anchor_hash) VALUES ('a','drep','drep','yes','${timestamp(609)}',609,'vote-tx','ipfs://vote','vote-anchor');
      INSERT INTO drep_timeline_event (event_type,timestamp,epoch,slot,tx_hash,drep_id,metadata) VALUES ('vote','${timestamp(609)}',609,9,'vote-tx','drep','{}');`);
    const answer = page(
      await get({ filterValues: 'voting_activity' }).expect(200),
    );
    expect(flatten(answer)).toHaveLength(1);
    expect(flatten(answer)[0]).toMatchObject({
      origin: 'chain',
      txHash: 'vote-tx',
      rationale: { url: 'ipfs://vote', hash: 'vote-anchor' },
      govActionHash: 'proposal-anchor',
      proposal: { txHash: 'action-tx' },
      action: {
        id: 'a',
        title: 'Action title',
        status: 'voting_open',
        type: 'info_action',
      },
    });
    expect(flatten(answer)[0]).toMatchObject({
      drep_yes_count: 1,
      cc_yes_count: 0,
    });
    expect(JSON.stringify(answer)).not.toContain('not the vote rationale');
    const summary = (await figures()).summary;
    expect(summary.votes).toMatchObject({
      total: 1,
      yes: 1,
      withRationale: 1,
    });
    expect(summary.votes.byEpoch).toHaveLength(6);
    expect(summary.votes.byEpoch.at(-1)).toEqual({
      epoch: 609,
      count: 1,
    });
    await get(
      { cursor: '600', filterValues: 'note' },
      cookie(1, 'owner'),
    ).expect(200);
    expect((await figures('drep', cookie(1, 'owner'))).summary).toEqual(
      summary,
    );
    expect(answer).not.toHaveProperty('summary');
  });
  it('bundles mixed joins/leaves within one UTC day, retaining historical origins and unknown amounts', async () => {
    await db.query(`INSERT INTO drep_timeline_event (event_type,timestamp,epoch,slot,tx_hash,drep_id,stake_address,previous_drep,metadata) VALUES
      ('delegation','${timestamp(608, 1000)}',608,1,'a','other','stake1',null,'{}'),
      ('delegation','${timestamp(609, 1000)}',609,2,'b','drep','stake1',null,'{"total_stake":"9007199254740993"}'),
      ('undelegation','${timestamp(609, 2000)}',609,3,'c','drep','stake2',null,'{"total_stake":"1","target_drep":null}'),
      ('delegation','${timestamp(608, 2000)}',608,4,'d','drep','stake3',null,'{}');`);
    const answer = page(await get({ filterValues: 'delegation' }).expect(200));
    const bundle = answer.epochs[0].items[0];
    expect(bundle).toMatchObject({
      count: 2,
      netLovelace: '9007199254740992',
      joinedCount: 1,
      leftCount: 1,
    });
    expect(
      bundle.items.find((entry) => entry.type === 'delegation').from,
    ).toEqual({ kind: 'drep', id: 'other', name: 'Other DRep' });
    expect(
      bundle.items.find((entry) => entry.type === 'undelegation').to,
    ).toEqual({ kind: 'none' });
    for (const entry of bundle.items)
      expect(entry).toMatchObject({ tx_hash: entry.txHash });
    expect(bundle.items.map((entry) => entry.txHash).sort()).toEqual([
      'b',
      'c',
    ]);
    const unknown = flatten(answer).find(
      (entry) => entry.stake_address === 'stake3',
    );
    expect(unknown.from).toEqual({ kind: 'unknown' });
    expect(unknown.total_stake).toBeNull();
    expect((await figures()).summary.delegationChanges.netLovelace).toBeNull();
  });
  it.each(['drep_always_abstain', 'drep_always_no_confidence'])(
    'automatic option %s starts at its first join and omits vote figures and nondelegation events',
    async (automaticId) => {
      await db.query(`INSERT INTO drep_timeline_event (event_type,timestamp,epoch,slot,tx_hash,drep_id,metadata) VALUES
      ('registration','${timestamp(599)}',599,1,'a','${automaticId}','{}'),
      ('undelegation','${timestamp(600)}',600,1,'old','${automaticId}','{}'),
      ('delegation','${timestamp(605)}',605,2,'b','${automaticId}','{"first_delegation":true,"total_stake":"100"}');`);
      const answer = page(await get({}, undefined, automaticId).expect(200));
      expect(answer).toMatchObject({
        registrationEpoch: null,
        recordStartEpoch: 605,
        lastEpoch: 605,
        nextCursor: null,
      });
      expect((await figures(automaticId)).summary).not.toHaveProperty('votes');
      expect(flatten(answer).map((entry) => entry.type)).toEqual([
        'delegation',
      ]);
    },
  );
  it('reports unknown vote time honestly and never substitutes index creation time or vote-only freshness', async () => {
    await db.query(`DELETE FROM note; DELETE FROM drep_timeline_event;
      INSERT INTO proposal_votes (proposal_id,voter,voter_role,vote,block_time,vote_epoch,tx_hash) VALUES ('unknown','drep','drep','yes',null,null,'unknown-tx');
      INSERT INTO sync_state VALUES ('drep-votes:last-success',now(),609);`);
    const result = page(await get().expect(200));
    expect(result).toMatchObject({
      hasActivity: true,
      matchingEventCount: 0,
      updatedAt: null,
      epoch: null,
      chainEpoch: 609,
      freshnessReason: 'timeline_sync_marker_unavailable',
      completeness: { unplacedVoteCount: 1 },
    });
    expect(flatten(result)).toEqual([]);
  });
  it('does not resurrect an older timed vote when the latest alias vote has unknown time', async () => {
    await db.query(`INSERT INTO proposal_votes (proposal_id,voter,voter_role,vote,block_time,vote_epoch,tx_hash,block_slot) VALUES
      ('same','drep','drep','yes','${timestamp(609)}',609,'old',100),
      ('same','drep','drep','no',null,609,'latest',200);`);
    const result = page(
      await get({ filterValues: 'voting_activity' }).expect(200),
    );
    expect(result.matchingEventCount).toBe(0);
    expect(flatten(result)).toEqual([]);
    expect((await figures()).summary.votes).toMatchObject({
      total: 1,
      no: 1,
      yes: 0,
    });
  });
  it('classifies recorded metadata and claim events without inventing a chain hash for the claim', async () => {
    await db.query(`INSERT INTO drep_timeline_event (event_type,timestamp,epoch,slot,tx_hash,drep_id,metadata) VALUES
      ('metadata_update','${timestamp(609, 1000)}',609,3,'metadata-tx','drep','{}'),
      ('profile_claim','${timestamp(609, 2000)}',609,4,'not-chain','drep','{}');
      INSERT INTO drep_site_event (event_key,event_type,profile_id,drep_id,actor_signature_id,occurred_at,source,evidence_ref) VALUES ('profile-claim:1','profile_claim',1,'drep',1,'${timestamp(609, 2000)}','audit_recovery','test-audit');`);
    const result = page(await get().expect(200));
    expect(
      flatten(result).find((entry) => entry.type === 'metadata_update'),
    ).toMatchObject({ origin: 'chain', txHash: 'metadata-tx' });
    expect(
      flatten(result).find((entry) => entry.type === 'profile_claim'),
    ).toMatchObject({ origin: '1694.io', txHash: null });
  });
  it('reads the production claim event through HTTP with its original database date and no chain reference', async () => {
    await db.query(
      `TRUNCATE signature,drep,drep_timeline_event,drep_site_event RESTART IDENTITY`,
    );
    // Keep the test tip at 609 while using the real database clock for the claim.
    const [{ anchor }] = await db.query<{ anchor: string }[]>(
      `SELECT (EXTRACT(EPOCH FROM now())*1000-609::bigint*${epochMs})::bigint::text AS anchor`,
    );
    const writer = app.get(DrepService);
    const originalGovernance = writer['governanceService'];
    Object.assign(writer, {
      governanceService: new GovernanceService(
        db,
        new ConfigService({ CARDANO_EPOCH_ANCHOR_MS: anchor }),
        writer['blockfrostService'],
      ),
    });
    try {
      const input = {
        voter_id: 'drep',
        drep_bech32: 'drep',
        stake_addr: 'owner',
        signatures: [{ key: 'key', signature: 'proof', type: 'drep' as const }],
      };
      await claimSiteProfile(db, input);
      await claimSiteProfile(db, input);
      const [{ occurred_at }] = await db.query<{ occurred_at: Date }[]>(
        'SELECT occurred_at FROM drep_site_event',
      );
      const result = page(await get().expect(200));
      expect(result.matchingEventCount).toBe(1);
      expect(flatten(result)).toMatchObject([
        {
          type: 'profile_claim',
          origin: '1694.io',
          txHash: null,
          tx_hash: null,
        },
      ]);
      expect(new Date(flatten(result)[0].timestamp).getTime()).toBe(
        occurred_at.getTime(),
      );
      expect(JSON.stringify(result)).not.toContain('actor_signature_id');
      expect(JSON.stringify(result)).not.toContain('evidence_ref');
    } finally {
      Object.assign(writer, { governanceService: originalGovernance });
    }
  });
  it('shows an API claim submitted in CIP-105 form on the CIP-129 Timeline of the same DRep', async () => {
    await db.query(
      `TRUNCATE signature,drep,drep_timeline_event,drep_site_event RESTART IDENTITY`,
    );
    const chainDRep = ChainDRep.new_key_hash(
      Ed25519KeyHash.from_hex('cd'.repeat(28)),
    );
    const cip129 = chainDRep.to_bech32(true);
    const cip105 = chainDRep.to_bech32(false);
    await db.query(`INSERT INTO dreps VALUES ($1,$2,null)`, [
      cip129,
      'cd'.repeat(28),
    ]);
    const [{ anchor }] = await db.query<{ anchor: string }[]>(
      `SELECT (EXTRACT(EPOCH FROM now())*1000-609::bigint*${epochMs})::bigint::text AS anchor`,
    );
    const writer = app.get(DrepService);
    const originalGovernance = writer['governanceService'];
    Object.assign(writer, {
      governanceService: new GovernanceService(
        db,
        new ConfigService({ CARDANO_EPOCH_ANCHOR_MS: anchor }),
        writer['blockfrostService'],
      ),
    });
    try {
      // The claim form always submits CIP-105; chain tables hold CIP-129.
      await claimSiteProfile(db, {
        voter_id: cip105,
        drep_bech32: cip105,
        stake_addr: 'owner',
        signatures: [{ key: 'key', signature: 'proof', type: 'drep' }],
      });
      const result = page(await get({}, undefined, cip129).expect(200));
      expect(
        flatten(result).filter((entry) => entry.type === 'profile_claim'),
      ).toHaveLength(1);
    } finally {
      Object.assign(writer, { governanceService: originalGovernance });
    }
  });
  it('note edits preserve publication time and deleted/private notes cannot alter anonymous counts or coverage', async () => {
    const before = page(await get({ filterValues: 'note' }).expect(200));
    await db.query(`UPDATE note SET "updatedAt"=now(),content='edited' WHERE id=1;
      UPDATE note SET "deletedAt"=now() WHERE id IN (2,3);
      INSERT INTO note (id,"drepId",title,content,visibility,"createdAt") VALUES (9,1,'Hidden extra','hidden','myself','${timestamp(609)}');`);
    const after = page(await get({ filterValues: 'note' }).expect(200));
    expect(after.matchingEventCount).toBe(before.matchingEventCount);
    expect(after.completeness).toEqual(before.completeness);
    expect(flatten(after)[0].timestamp).toBe(flatten(before)[0].timestamp);
    expect(JSON.stringify(after)).not.toContain('Hidden extra');
  });
  it('never represents a site-only metadata edit without a chain transaction as chain-confirmed activity', async () => {
    const before = page(await get().expect(200));
    await db.query(`INSERT INTO drep_timeline_event (event_type,timestamp,epoch,slot,tx_hash,drep_id,metadata)
      VALUES ('metadata_update','${timestamp(609)}',609,0,'','drep','{"source":"local_profile_edit"}')`);
    const after = page(await get().expect(200));
    expect(after.matchingEventCount).toBe(before.matchingEventCount);
    expect(
      flatten(after).some((entry) => entry.type === 'metadata_update'),
    ).toBe(false);
  });
  it('never reports vote figures for negative epochs near genesis', async () => {
    const [{ summary }] = await db.query<{ summary: TimelineSummary }[]>(
      TIMELINE_FIGURES_SQL,
      [['drep'], 2, false],
    );
    expect(summary.votes?.byEpoch.map((row) => row.epoch)).toEqual([0, 1, 2]);
    expect(summary.delegationChanges.fromEpoch).toBe(0);
  });
  it('fails closed when delegation lookup fails', async () => {
    const source = {
      query: vi.fn().mockRejectedValue(new Error('unavailable')),
    } as unknown as DataSource;
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    expect(await resolveNoteVisibility(source, ['drep'], 'follower')).toEqual([
      'everyone',
    ]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('unavailable'));
    warn.mockRestore();
  });
  it('never presents a snapshot observation as a dated chain departure or counts its stake', async () => {
    await db.query(`INSERT INTO drep_timeline_event(event_type,timestamp,epoch,slot,tx_hash,drep_id,stake_address,metadata)
      VALUES('undelegation','${timestamp(609)}',609,0,'synthetic-undelegation-drep-stake','drep','stake','{"total_stake":"999","target_drep":null}')`);
    const result = await get({ eventTypes: 'delegation' });
    expect(result.status).toBe(200);
    expect(
      flatten(page(result)).some((e) =>
        e.txHash?.startsWith('synthetic-undelegation-'),
      ),
    ).toBe(false);
    const [figures] = await db.query<{ summary: TimelineSummary }[]>(
      TIMELINE_FIGURES_SQL,
      [['drep'], 609, false],
    );
    expect(figures.summary.delegationChanges.left).toBe(0);
  });
  it('reuses unchanged public figures across readers, ignores reader/filter inputs, and preserves source time', async () => {
    const first = await figures();
    const aggregate = vi.spyOn(db, 'transaction');
    const response = await http()
      .get('/dreps/drep/activity/figures')
      .query({ stakeKey: 'owner', filterValues: 'note', cursor: '600' })
      .set('Cookie', cookie(1, 'owner'))
      .expect(200);
    expect(response.body).toEqual(first);
    expect(aggregate).not.toHaveBeenCalled();
    // The network label is public; no note title, preview or body may leak.
    const { network, ...rest } = response.body as TimelineFiguresResponse;
    expect(network).toBe('preview');
    expect(JSON.stringify(rest)).not.toMatch(
      /Follower secret|Owner secret|Public|preview|content/,
    );
    expect((response.body as TimelineFiguresResponse).coverage).toBe('unknown');
    aggregate.mockRestore();
  });
  it('invalidates on actual mutations, source markers, deletion and truncate, but not a transaction abort or note changes', async () => {
    const first = await figures();
    await db.query(`UPDATE note SET title='New private title'`);
    expect(await figures()).toEqual(first);
    await db.query('BEGIN');
    await db.query(
      `INSERT INTO proposal_votes(proposal_id,voter,voter_role,vote) VALUES('aborted','drep','drep','yes')`,
    );
    await db.query('ROLLBACK');
    expect(await figures()).toEqual(first);
    await db.query(
      `INSERT INTO proposal_votes(proposal_id,voter,voter_role,vote) VALUES('kept','drep','drep','yes')`,
    );
    const added = await figures();
    expect(added.summary.votes?.total).toBe(1);
    expect(BigInt(added.sourceRevision.split(':')[1])).toBeGreaterThan(
      BigInt(first.sourceRevision.split(':')[1]),
    );
    await db.query(`DELETE FROM proposal_votes`);
    const removed = await figures();
    expect(removed.summary.votes?.total).toBe(0);
    expect(removed.sourceRevision).not.toBe(added.sourceRevision);
    await db.query(
      `INSERT INTO sync_state VALUES('drep-votes:last-success',now(),608)`,
    );
    expect((await figures()).sourceRevision).not.toBe(removed.sourceRevision);
    const beforeTruncate = await figures();
    await db.query('TRUNCATE drep_timeline_event');
    expect((await figures()).sourceRevision).not.toBe(
      beforeTruncate.sourceRevision,
    );
  });
  it('coalesces aggregate misses across equivalent DRep aliases', async () => {
    const hash = Ed25519KeyHash.from_hex('ab'.repeat(28));
    const drep = ChainDRep.new_key_hash(hash);
    const modern = drep.to_bech32(false),
      legacy = drep.to_bech32(true);
    await db.query('INSERT INTO dreps(drep_id,hex) VALUES($1,$3),($2,$3)', [
      modern,
      legacy,
      'ab'.repeat(28),
    ]);
    await db.query(
      "INSERT INTO proposal_votes(proposal_id,voter,voter_role,vote) VALUES('legacy-vote',$1,'drep','yes')",
      [legacy],
    );
    const compute = vi.spyOn(db, 'transaction');
    const replies = await Promise.all([
      figures(modern),
      figures(legacy),
      figures(modern),
    ]);
    expect(replies[0]).toEqual(replies[1]);
    expect(replies[0].summary.votes?.total).toBe(1);
    expect(compute).toHaveBeenCalledTimes(1);
    compute.mockRestore();
  });
  it('separates script/key credentials with the same hash and partitions network and epoch cache entries', async () => {
    const key = ChainDRep.new_key_hash(
      Ed25519KeyHash.from_hex('cd'.repeat(28)),
    );
    const script = ChainDRep.new_script_hash(
      ScriptHash.from_hex('cd'.repeat(28)),
    );
    const keyId = key.to_bech32(false),
      scriptId = script.to_bech32(false);
    await db.query('INSERT INTO dreps(drep_id,hex) VALUES($1,$3),($2,$3)', [
      keyId,
      scriptId,
      'cd'.repeat(28),
    ]);
    await db.query(
      "INSERT INTO proposal_votes(proposal_id,voter,voter_role,vote) VALUES('key',$1,'drep','yes'),('script',$2,'drep','no')",
      [key.to_bech32(true), script.to_bech32(true)],
    );
    expect((await figures(keyId)).summary.votes).toMatchObject({
      total: 1,
      yes: 1,
      no: 0,
    });
    expect((await figures(scriptId)).summary.votes).toMatchObject({
      total: 1,
      yes: 0,
      no: 1,
    });
    const compute = vi.spyOn(db, 'transaction');
    // The route above already cached (preview, 609); use two fresh partitions.
    const main = await loadTimelineFigures(db, 'mainnet', keyId, 609);
    const other = await loadTimelineFigures(db, 'unknown', keyId, 609);
    const next = await loadTimelineFigures(db, 'mainnet', keyId, 610);
    expect(main.network).not.toBe(other.network);
    expect(next.epoch).toBe(610);
    expect(compute).toHaveBeenCalledTimes(3);
    compute.mockRestore();
  });
  it('does not cache aggregate errors as successful zeros and recovers at the same revision', async () => {
    await db.query('ALTER TABLE proposal_votes RENAME TO unavailable_votes');
    await http().get('/dreps/drep/activity/figures').expect(500);
    await db.query('ALTER TABLE unavailable_votes RENAME TO proposal_votes');
    expect((await figures()).summary.votes?.total).toBe(0);
  });

  it('bounds a locked aggregate with the SQL timeout and permits an uncached retry', async () => {
    const [{ schema }] = await db.query<{ schema: string }[]>(
      'SELECT current_schema() AS schema',
    );
    const locker = await new DataSource({
      type: 'postgres',
      url: process.env.TIMELINE_TEST_DATABASE_URL,
    }).initialize();
    try {
      await locker.query('BEGIN');
      await locker.query(
        `LOCK TABLE ${schema}.proposal_votes IN ACCESS EXCLUSIVE MODE`,
      );
      await http().get('/dreps/drep/activity/figures').expect(500);
    } finally {
      await locker.query('ROLLBACK');
      await locker.destroy();
    }
    expect((await figures()).summary.votes?.total).toBe(0);
  });

  it('uses a new revision namespace when the migration is reverted and recreated', async () => {
    const first = await figures();
    const runner = db.createQueryRunner();
    const migration = new TimelineFiguresRevision1796013000000();
    try {
      await migration.down(runner);
      await migration.up(runner);
    } finally {
      await runner.release();
    }
    const next = await figures();
    expect(next.sourceRevision.split(':')[0]).not.toBe(
      first.sourceRevision.split(':')[0],
    );
    expect(next.sourceUpdatedAt).toBeNull();
    expect(next.summary).toEqual(first.summary);
  });
  it('keeps the private list available when the figures source marker is unavailable', async () => {
    await figures();
    await db.query('DELETE FROM timeline_figures_revision');
    try {
      const result = page(await get().expect(200));
      expect(result.figuresRevision).toBeNull();
      expect(result.matchingEventCount).toBeGreaterThan(0);
      await http().get('/dreps/drep/activity/figures').expect(503);
    } finally {
      await db.query('INSERT INTO timeline_figures_revision(id) VALUES(1)');
    }
  });

  const boundary = async (epoch: number, complete = true) => {
    await db.query(
      `INSERT INTO delegator_stake_epochs(network,drep_id,epoch_no,boundary_time,boundary_slot,block_hash,source,source_revision,evidence_ref,digest,expected_members,expected_total_lovelace,complete)
      VALUES('preview','drep',$1::integer,$2,$1::bigint,repeat('a',64),'fixture','rev','receipt',repeat('b',64),0,0,$3)`,
      [epoch, timestamp(epoch), complete],
    );
  };
  const stake = async (
    epoch: number,
    address: string,
    amount: string,
    continuous = true,
  ) => {
    await db.query(
      `INSERT INTO delegator_stake_epoch_members VALUES('preview','drep',$1,$2,$3,$4)`,
      [epoch, address, amount, continuous],
    );
  };
  it('derives exact thresholded stake changes, filters and bundles them without counting joins/leaves', async () => {
    // The migration's trigger freezes these floors; changing them needs a new migration.
    expect([STAKE_CHANGE_MIN_ADA, STAKE_CHANGE_MIN_PERCENT]).toEqual([
      1_000, 1,
    ]);
    await boundary(608);
    await boundary(609);
    const cases = [
      ['equal', '100000000000', '101000000000', true],
      ['down', '100000000000', '99000000000', true],
      ['only-percent', '1000000000', '1100000000', true],
      ['only-ada', '1000000000000', '1001000000000', true],
      ['rejoined', '100000000000', '110000000000', false],
      ['big', '9007199254740993', '10007199254740993', true],
      ['zero', '0', '1000000000', true],
    ] as const;
    for (const [address, before, after, continuous] of cases) {
      await stake(608, address, before);
      await stake(609, address, after, continuous);
    }
    await stake(609, 'new', '100000000000');
    await stake(608, 'left', '100000000000');
    await db.query('UPDATE delegator_stake_epochs SET complete=complete');
    const res = await request(app.getHttpServer() as Server)
      .get('/dreps/drep/activity?cursor=609&minItems=1&filterValues=delegation')
      .expect(200);
    const result = page(res);
    const all = flatten(result);
    expect(all).toHaveLength(3);
    expect(all.find((e) => e.stake_address === 'equal')).toMatchObject({
      type: 'stake_change',
      deltaLovelace: '1000000000',
      stakeAfterLovelace: '101000000000',
      txHash: null,
    });
    expect(all.find((e) => e.stake_address === 'down')).toMatchObject({
      deltaLovelace: '-1000000000',
    });
    expect(all.find((e) => e.stake_address === 'big')).toMatchObject({
      stakeAfterLovelace: '10007199254740993',
    });
    expect(result.matchingEventCount).toBe(3);
    expect(result.epochs[0].items[0]).toMatchObject({
      stakeChangeCount: 3,
      count: 3,
      joinedCount: 0,
      leftCount: 0,
    });
    expect((await figures()).summary.delegationChanges).toMatchObject({
      joined: 0,
      left: 0,
      netLovelace: '0',
    });
    expect(result.completeness.stakeChanges).toBe('available');
  });
  it('requires complete adjacent boundaries, revokes events after invalidation and never treats absent rows as zero', async () => {
    await boundary(608);
    await boundary(609, false);
    await stake(608, 'wallet', '100000000000');
    await stake(609, 'wallet', '110000000000');
    const get = async () =>
      page(
        await request(app.getHttpServer() as Server)
          .get(
            '/dreps/drep/activity?cursor=609&minItems=1&filterValues=delegation',
          )
          .expect(200),
      );
    expect(flatten(await get())).toHaveLength(0);
    expect((await get()).completeness.stakeChanges).toBe('unavailable');
    await db.query('UPDATE delegator_stake_epochs SET complete=true');
    expect(flatten(await get())).toHaveLength(1);
    await db.query('DELETE FROM delegator_stake_epochs WHERE epoch_no=608');
    expect(flatten(await get())).toHaveLength(0);
    expect((await get()).completeness.stakeChanges).toBe('unavailable');
  });
  it('counts twenty raw stake changes toward the minimum across epochs and requires coverage for the whole page', async () => {
    for (const epoch of [607, 608, 609]) await boundary(epoch);
    for (let i = 0; i < 12; i++) {
      await stake(607, `wallet-${i}`, '100000000000');
      await stake(608, `wallet-${i}`, '101000000000');
      await stake(609, `wallet-${i}`, '103000000000');
    }
    await db.query('UPDATE delegator_stake_epochs SET complete=complete');
    const result = page(
      await request(app.getHttpServer() as Server)
        .get('/dreps/drep/activity?cursor=609&filterValues=delegation')
        .expect(200),
    );
    expect(flatten(result)).toHaveLength(24);
    expect(result.lastEpoch).toBe(608);
    expect(result.completeness.stakeChanges).toBe('available');
    await db.query(
      'UPDATE delegator_stake_epochs SET complete=false WHERE epoch_no=607',
    );
    const revoked = page(
      await request(app.getHttpServer() as Server)
        .get('/dreps/drep/activity?cursor=609&filterValues=delegation')
        .expect(200),
    );
    expect(flatten(revoked)).toHaveLength(12);
    expect(revoked.completeness.stakeChanges).toBe('unavailable');
  });
  it.each([
    { network: '', semantics: '' },
    { network: 'mainnet', semantics: '' },
    { network: 'mainnet', semantics: 'closing_epoch' },
  ])(
    'serves boundary stake changes only for the signed-off snapshot network %j',
    async ({ network, semantics }) => {
      vi.stubEnv('DREP_SNAPSHOT_NETWORK', network);
      vi.stubEnv('DREP_EPOCH_SEMANTICS', semantics);
      await boundary(608);
      await boundary(609);
      await stake(608, 'wallet', '100000000000');
      await stake(609, 'wallet', '110000000000');
      await db.query('UPDATE delegator_stake_epochs SET complete=complete');
      const result = page(
        await request(app.getHttpServer() as Server)
          .get(
            '/dreps/drep/activity?cursor=609&minItems=1&filterValues=delegation',
          )
          .expect(200),
      );
      expect(flatten(result)).toHaveLength(0);
      expect(result.matchingEventCount).toBe(0);
      expect(result.completeness.stakeChanges).toBe('unavailable');
    },
  );
  it('exposes unknown whole-history coverage identically across note audiences', async () => {
    vi.stubEnv('CARDANO_NETWORK', 'preview');
    const publicCoverage = page(await get().expect(200)).coverage;
    expect(publicCoverage).toEqual({
      state: 'unknown',
      fromEpoch: 600,
      throughEpoch: null,
      updatedAt: null,
      stale: null,
    });
    for (const [id, key] of [
      [1, 'owner'],
      [2, 'follower'],
      [3, 'elsewhere'],
    ] as const) {
      expect(page(await get({}, cookie(id, key)).expect(200)).coverage).toEqual(
        publicCoverage,
      );
    }
    await db.query(
      `UPDATE note SET "deletedAt"=now() WHERE visibility<>'everyone'`,
    );
    expect(page(await get().expect(200)).coverage).toEqual(publicCoverage);
  });

  it('publishes only weakest-source freshness and revokes it after public-source rollback', async () => {
    vi.stubEnv('CARDANO_NETWORK', 'preview');
    // Trusted synthetic receipts test consumption; they do not attest real source history.
    await db.query(`INSERT INTO timeline_source_coverage(network,drep_id,source,state,from_epoch,from_slot,from_hash,
      through_epoch,through_slot,through_hash,range_basis,backfill_state,source_revision,source_sha256,approval_ref,
      identities_sha256,verified_count,successful_at,from_time,through_time)
      SELECT 'preview','drep',s,'verified',600,1,repeat('a',64),
      CASE WHEN s='delegation' THEN 607 ELSE 609 END,1000,repeat('b',64),'first_registration','complete',
      'synthetic-test',repeat('c',64),'fixture-only',repeat('d',64),0,
      CASE WHEN s='votes' THEN '2026-01-01'::timestamptz ELSE '2026-01-02'::timestamptz END,
      '2026-01-01'::timestamptz,'2026-01-02'::timestamptz
      FROM unnest(ARRAY['registration','retirement','metadata_update','delegation','undelegation','votes','profile_claim','stake_changes','note_publication']) s
      ON CONFLICT(network,drep_id,source) DO UPDATE SET state='verified'`);
    const response = page(await get().expect(200));
    expect(response).toMatchObject({
      updatedAt: '2026-01-01T00:00:00.000Z',
      epoch: 607,
      freshnessReason: null,
      coverage: { state: 'complete', throughEpoch: 607, stale: true },
    });
    await db.query(
      `UPDATE note SET "deletedAt"=now() WHERE visibility<>'everyone'`,
    );
    expect(page(await get().expect(200)).coverage).toEqual(response.coverage);
    await db.query(
      `DELETE FROM drep_timeline_event WHERE event_type='registration'`,
    );
    expect(page(await get().expect(200))).toMatchObject({
      updatedAt: null,
      epoch: null,
      freshnessReason: 'timeline_sync_marker_unavailable',
      coverage: { state: 'unknown' },
    });
  });
});
