import { runtimeFixture } from '../src/runtime-config/runtime-config.fixture';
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
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import request from 'supertest';
import type { Server } from 'node:http';
import { GovernanceSessionService } from 'src/auth/governance-session.service';
import { DrepMatchService } from 'src/drep/drep-match.service';
import { ClaimService } from '../src/drep/claim.service';
import { prepareTimelineDatabase } from './fixtures/timeline-database';
import { useGatewayNetwork } from './helpers/gateway-tip';
import { DrepController } from '../src/drep/drep.controller';
import { DrepService } from '../src/drep/drep.service';
import { GovernanceService } from '../src/governance/governance.service';
import { VoterService } from '../src/voter/voter.service';
import { MiscellaneousService } from '../src/miscellaneous/miscellaneous.service';
import type { BlockfrostService } from '../src/blockfrost/blockfrost.service';
import { GatewayGovernanceUnavailable } from '../src/blockfrost/gateway-governance';
import type { GatewayActions } from '../src/governance/gateway-actions';
import { GatewayDRepTimeline } from '../src/governance/gateway-drep-timeline';
import { canonicalActionId } from '../src/governance/action-id';
import { JwtStrategy } from '../src/auth/strategies/jwt.strategy';
import { SESSION_COOKIE } from '../src/auth/session-cookie';
import { Signature } from '../src/entities/signatures.entity';
import { Drep } from '../src/entities/drep.entity';
import type { loadDRepTimeline } from '../src/governance/drep-timeline';
import type { TimelineFiguresResponse } from '../src/common/drep-timeline.contract';
import type { DRepTimelineEntry } from '../src/common/drep-timeline.types';

type TimelinePage = Awaited<ReturnType<typeof loadDRepTimeline>>;
const page = (response: { body: unknown }): TimelinePage =>
  response.body as TimelinePage;
const epochMs = 86_400_000;
const at = (epoch: number, offset = 0) =>
  new Date(epoch * epochMs + offset).toISOString().replace('.000Z', 'Z');
const hex = (n: number) => n.toString(16).padStart(64, '0');
const action = (n: number) => canonicalActionId(`${hex(1000 + n)}#0`);

interface GatewayEvent {
  kind: 'registration' | 'update' | 'retirement' | 'vote';
  tx_hash: string;
  epoch: number;
  slot: number;
  at: string;
  anchor_url: string | null;
  anchor_hash: string | null;
  proposal_id: string | null;
  vote: 'yes' | 'no' | 'abstain' | null;
}
const certificate = (
  kind: GatewayEvent['kind'],
  n: number,
  epoch: number,
): GatewayEvent => ({
  kind,
  tx_hash: hex(n),
  epoch,
  slot: epoch * 86_400 + n,
  at: at(epoch, n * 1000),
  anchor_url: null,
  anchor_hash: null,
  proposal_id: null,
  vote: null,
});
const vote = (
  n: number,
  epoch: number,
  proposal: number,
  choice: 'yes' | 'no' | 'abstain',
  rationale = false,
): GatewayEvent => ({
  ...certificate('vote', n, epoch),
  proposal_id: action(proposal),
  vote: choice,
  anchor_url: rationale ? `ipfs://rationale-${n}` : null,
  anchor_hash: rationale ? hex(5000 + n) : null,
});

/**
 * The Cardano gateway as the adapter reads it: native envelopes, live cursors,
 * the DRep timeline route and the DRep voting record. Faults are injected per test.
 */
function gatewayDouble(tip: number) {
  const state = {
    events: [] as GatewayEvent[],
    failTimeline: null as GatewayGovernanceUnavailable | Error | null,
    malformed: false,
    rollbackOnce: false,
    reads: [] as string[],
  };
  const envelope = (data: unknown, next: string | null = null) => ({
    source: 'dbsync',
    epoch: tip,
    block_height: 1,
    slot: tip * 86_400,
    updated_at: at(tip),
    data,
    next_cursor: next,
  });
  const readGatewayGovernance = vi.fn(
    (route: string, query: Record<string, string | number> = {}) => {
      state.reads.push(route);
      if (route === 'tip')
        return Promise.resolve({
          ...envelope({ network: process.env.CARDANO_NETWORK }),
        });
      const timeline = /^dreps\/(.+)\/timeline$/.exec(route);
      if (timeline) {
        if (state.failTimeline) return Promise.reject(state.failTimeline);
        if (timeline[1] === 'unregistered')
          return Promise.reject(new GatewayGovernanceUnavailable(route, 404));
        const limit = Number(query.limit);
        const from = query.after ? Number(String(query.after).slice(1)) : 0;
        if (query.after && state.rollbackOnce) {
          state.rollbackOnce = false;
          return Promise.reject(new GatewayGovernanceUnavailable(route, 409));
        }
        const rows = state.events.slice(from, from + limit);
        const next =
          from + limit < state.events.length ? `c${from + limit}` : null;
        return Promise.resolve(
          envelope(
            state.malformed ? rows.map((row) => ({ ...row, epoch: -1 })) : rows,
            next,
          ),
        );
      }
      const record = /^drep-voting-record\/(.+)$/.exec(route);
      if (record) {
        const latest = new Map<string, GatewayEvent>();
        for (const event of state.events)
          if (event.kind === 'vote') latest.set(event.proposal_id, event);
        const cast = [...latest.values()].filter(
          (event) => event.vote === query.vote,
        );
        const offset = Number(query.offset);
        return Promise.resolve(
          envelope({
            total_items: cast.length,
            rows: cast
              .slice(offset, offset + Number(query.limit))
              .map((event) => ({
                vote: event.vote,
                vote_epoch: event.epoch,
                anchor_url: event.anchor_url,
              })),
          }),
        );
      }
      return Promise.reject(new Error(`Unexpected gateway route ${route}`));
    },
  );
  return {
    state,
    chain: {
      readGatewayGovernance,
      getLatestBlock: vi.fn().mockResolvedValue({ epoch: tip }),
    },
  };
}

/** Action titles from a matching anchor; one action is unknown to the ledger. */
const actions = {
  byIds: (refs: readonly string[]) =>
    Promise.resolve(
      new Map(
        [1, 2, 3]
          .filter((n) => refs.includes(`${hex(1000 + n)}#0`))
          .map((n) => [
            `${hex(1000 + n)}#0`,
            {
              id: action(n),
              tx_hash: hex(1000 + n),
              cert_index: 0,
              governance_type: 'info_action',
              status: null,
              deposit: null,
              return_address: null,
              submitted_epoch: 600,
              submitted_at: null,
              expiration: 620,
              ratified_epoch: n === 2 ? 607 : null,
              enacted_epoch: null,
              dropped_epoch: null,
              expired_epoch: null,
              anchor_url: null,
              anchor_hash: null,
            },
          ]),
      ),
    ),
  anchor: (a: { tx_hash: string }) =>
    Promise.resolve({
      state: 'match',
      document: { body: { title: `Action ${a.tx_hash.slice(-2)}` } },
    }),
} as unknown as GatewayActions;

describe('DRep Timeline: gateway chain source, app-owned site source, real session over HTTP', () => {
  let db: DataSource;
  let cleanupDatabase: () => Promise<void>;
  let app: INestApplication;
  let gateway: ReturnType<typeof gatewayDouble>;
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
  const figures = async (id = 'drep') =>
    (await http().get(`/dreps/${id}/activity/figures`).expect(200))
      .body as TimelineFiguresResponse;
  const flatten = (body: TimelinePage): DRepTimelineEntry[] =>
    body.epochs.flatMap((epoch) => epoch.items);
  const ids = (body: TimelinePage) => flatten(body).map((entry) => entry.id);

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
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse(at(609)));
    await db.query(`TRUNCATE drep_site_event,dreps,drep,signature,drep_delegators,note;
      INSERT INTO drep (id) VALUES (1);
      INSERT INTO dreps VALUES ('drep','',null);
      INSERT INTO signature (id,"drepId","voterId",drep_bech32,"stakeKey") VALUES (1,1,'drep','drep','owner'),(2,null,null,null,'follower'),(3,null,null,null,'elsewhere');
      INSERT INTO drep_delegators VALUES ('drep','follower',now());
      INSERT INTO note (id,"drepId",title,content,visibility,"createdAt","updatedAt") VALUES
       (1,1,'Public','<p>First line</p>'||repeat('x',500),'everyone','${at(607)}','${at(609)}'),
       (2,1,'Follower secret','private audience','delegators','${at(605)}','${at(605)}'),
       (3,1,'Owner secret','private audience','myself','${at(605)}','${at(605)}'),
       (4,1,'Deleted note','gone','everyone','${at(606)}','${at(606)}');
      UPDATE note SET "deletedAt"=now() WHERE id=4;
      INSERT INTO drep_site_event (event_key,event_type,profile_id,drep_id,actor_signature_id,occurred_at,source,evidence_ref)
       VALUES ('profile-claim:1','profile_claim',1,'drep',1,'${at(601, 5000)}','audit_recovery','test-audit');`);
    gateway = gatewayDouble(609);
    gateway.state.events = [
      certificate('registration', 1, 600),
      vote(2, 602, 1, 'no'),
      vote(3, 604, 2, 'yes', true),
      // Replaces the 602 vote on action 1.
      vote(4, 606, 1, 'abstain', true),
      certificate('update', 5, 607),
      vote(6, 608, 3, 'yes'),
    ];
    const config = new ConfigService({
      JWT_SECRET: 'timeline-test-only-secret',
      CARDANO_EPOCH_ANCHOR_MS: '0',
    });
    const chain = gateway.chain as unknown as BlockfrostService;
    const governance = new GovernanceService(
      runtimeFixture(config),
      db,
      config,
      chain,
      undefined,
      actions,
    );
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
  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    await app?.close();
  });
  afterAll(async () => {
    await cleanupDatabase?.();
    await db?.destroy();
  });

  it('places gateway votes and certificates with site events in chronological epoch slots', async () => {
    const body = page(await get().expect(200));
    expect(body).toMatchObject({
      source: 'all',
      registrationEpoch: 600,
      recordStartEpoch: 600,
      firstEpoch: 609,
      lastEpoch: 600,
      nextCursor: null,
      hasActivity: true,
      updatedAt: at(609),
      epoch: 609,
      coverage: { state: 'unknown', fromEpoch: 600 },
      completeness: {
        stakeChanges: 'unavailable',
        delegations: { state: 'unavailable' },
        unplacedVoteCount: 0,
      },
    });
    expect(
      flatten(body).map((entry) => [entry.type, entry.epochNo, entry.origin]),
    ).toEqual([
      ['voting_activity', 608, 'chain'],
      ['metadata_update', 607, 'chain'],
      ['note', 607, '1694.io'],
      ['voting_activity', 606, 'chain'],
      ['voting_activity', 604, 'chain'],
      ['profile_claim', 601, '1694.io'],
      ['registration', 600, 'chain'],
    ]);
    expect(body.emptyEpochs).toEqual([609, 605, 603, 602]);
  });

  it('shows the latest vote per action with its rationale, status, title and stable identity', async () => {
    const first = flatten(page(await get().expect(200)));
    const votes = first.filter((entry) => entry.type === 'voting_activity');
    expect(votes.map((entry) => entry.id)).toEqual([
      `chain-vote-${hex(6)}-${action(3)}`,
      `chain-vote-${hex(4)}-${action(1)}`,
      `chain-vote-${hex(3)}-${action(2)}`,
    ]);
    expect(votes[1]).toMatchObject({
      vote: 'Abstain',
      txHash: hex(4),
      rationale: { url: 'ipfs://rationale-4', hash: hex(5004) },
      action: { id: action(1), title: 'Action e9', status: 'voting_open' },
    });
    expect(votes[2].action).toMatchObject({ status: 'ratified' });
    expect(JSON.stringify(first)).not.toContain(hex(2));
    gateway.state.events = [...gateway.state.events];
    const again = flatten(page(await get().expect(200)));
    expect(again.map((entry) => entry.id)).toEqual(
      first.map((entry) => entry.id),
    );
  });

  it('reconciles Timeline vote identities and figures with the gateway voting record', async () => {
    const body = page(await get({ sources: 'chain' }).expect(200));
    const listed = flatten(body).filter(
      (entry) => entry.type === 'voting_activity',
    );
    const figure = await figures();
    expect(figure.summary.votes).toEqual({
      total: listed.length,
      yes: 2,
      no: 0,
      abstain: 1,
      withRationale: 2,
      byEpoch: [604, 605, 606, 607, 608, 609].map((epoch) => ({
        epoch,
        count: listed.filter((entry) => entry.epochNo === epoch).length,
      })),
    });
    expect(figure.summary.delegationChanges).toBeNull();
    expect(figure.sourceRevision).toBe(String(609 * 86_400));
    expect(
      gateway.state.reads.filter((route) => route.startsWith('drep-voting')),
    ).toHaveLength(3);
  });

  it('answers each source independently with its own window and no foreign entries', async () => {
    const chain = page(
      await get({ sources: 'chain', minItems: 2 }).expect(200),
    );
    const site = page(await get({ sources: 'site', minItems: 2 }).expect(200));
    expect(chain.source).toBe('chain');
    expect(flatten(chain).every((entry) => entry.origin === 'chain')).toBe(
      true,
    );
    expect(chain).toMatchObject({ firstEpoch: 609, lastEpoch: 607 });
    expect(site.source).toBe('site');
    expect(flatten(site).every((entry) => entry.origin === '1694.io')).toBe(
      true,
    );
    expect(site).toMatchObject({
      firstEpoch: 609,
      lastEpoch: 601,
      registrationEpoch: null,
      recordStartEpoch: 601,
      updatedAt: null,
    });
    expect(
      gateway.state.reads.filter((route) => route.includes('timeline')),
    ).toHaveLength(1);
    const filled = page(
      await get({
        sources: 'chain',
        cursor: '606',
        throughEpoch: 601,
      }).expect(200),
    );
    expect(filled).toMatchObject({
      firstEpoch: 606,
      lastEpoch: 601,
      nextCursor: '600',
    });
    await get({ sources: 'chain', cursor: '606', throughEpoch: 607 }).expect(
      400,
    );
    await get({ sources: 'elsewhere' }).expect(400);
  });

  it('pages older and newer with adjacent cursors, no skipped or repeated records', async () => {
    const seen: string[] = [];
    let cursor: string | null | undefined;
    do {
      const body = page(
        await get({ minItems: 2, ...(cursor ? { cursor } : {}) }).expect(200),
      );
      seen.push(...ids(body));
      cursor = body.nextCursor;
    } while (cursor);
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen).toEqual(ids(page(await get({ minItems: 100 }).expect(200))));
    const newer = page(
      await get({ cursor: '601', loadDirection: 'newer', minItems: 2 }).expect(
        200,
      ),
    );
    expect(newer).toMatchObject({ firstEpoch: 601, lastEpoch: 604 });
    expect(newer.epochs.map((epoch) => epoch.epochNo)).toEqual([
      601, 602, 603, 604,
    ]);
    for (const bad of ['garbage', '610', '', '604_bad'])
      await get({ cursor: bad }).expect(400);
  });

  it('walks many gateway pages and restarts once after a cursor rollback without duplicates', async () => {
    gateway.state.events = [
      certificate('registration', 1, 600),
      ...Array.from({ length: 230 }, (_, i) =>
        vote(10 + i, 601 + (i % 8), 10 + i, 'yes'),
      ),
    ];
    gateway.state.rollbackOnce = true;
    const body = page(
      await get({ sources: 'chain', minItems: 100 }).expect(200),
    );
    expect(body.matchingEventCount).toBe(231);
    expect(new Set(ids(body)).size).toBe(ids(body).length);
  });

  it('reports a failed, malformed or wrong-network chain read as unavailable, while the site source still answers', async () => {
    for (const failure of [
      new GatewayGovernanceUnavailable('dreps/drep/timeline', 503),
      new GatewayGovernanceUnavailable('dreps/drep/timeline', 200),
      'malformed',
    ] as const) {
      gateway.state.failTimeline = failure === 'malformed' ? null : failure;
      gateway.state.malformed = failure === 'malformed';
      // A failed read is held briefly; each fault starts from a fresh reader.
      const governance = app.get(DrepService)['governanceService'];
      governance['drepTimeline'] = new GatewayDRepTimeline(
        gateway.chain as unknown as BlockfrostService,
      );
      const chain = await get({ sources: 'chain' }).expect(503);
      expect(JSON.stringify(chain.body)).not.toContain('"epochs"');
      await get().expect(503);
      const site = page(await get({ sources: 'site' }).expect(200));
      expect(flatten(site).length).toBeGreaterThan(0);
    }
  });

  it('treats a DRep the ledger does not know as an empty chain record, not a failure', async () => {
    const chain = page(
      await get({ sources: 'chain' }, undefined, 'unregistered').expect(200),
    );
    expect(chain).toMatchObject({
      hasActivity: false,
      matchingEventCount: 0,
      registrationEpoch: null,
      nextCursor: null,
    });
  });

  it('filters restricted and deleted notes before counts and pages using only the signed session', async () => {
    const anonymous = await get({ filterValues: 'note' }).expect(200);
    expect(anonymous.headers['cache-control']).toBe('private, no-store');
    expect(anonymous.headers.vary).toContain('Cookie');
    expect(page(anonymous).matchingEventCount).toBe(1);
    expect(flatten(page(anonymous))[0]).not.toHaveProperty('content');
    for (const [id, key, expected] of [
      [1, 'owner', 3],
      [2, 'follower', 2],
      [3, 'elsewhere', 1],
    ] as const) {
      const answer = page(
        await get(
          { filterValues: 'note', sources: 'site' },
          cookie(id, key),
        ).expect(200),
      );
      expect(answer.matchingEventCount).toBe(expected);
      expect(JSON.stringify(answer)).not.toContain('Deleted note');
    }
    const forged = await get({
      filterValues: 'note',
      stakeKey: 'owner',
    }).expect(200);
    expect(JSON.stringify(forged.body)).not.toContain('secret');
  });

  it.each(['drep_always_abstain', 'drep_always_no_confidence'])(
    '%s reads no DRep events and reports delegations unavailable rather than empty',
    async (option) => {
      const body = page(await get({}, undefined, option).expect(200));
      expect(body).toMatchObject({
        hasActivity: false,
        completeness: { delegations: { state: 'unavailable' } },
      });
      expect(
        gateway.state.reads.some((route) => route.includes('timeline')),
      ).toBe(false);
      expect((await figures(option)).summary).toEqual({
        delegationChanges: null,
      });
    },
  );
});
