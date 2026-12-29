import { type INestApplication, Logger, RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { ConfigModule } from '@nestjs/config';
import { DiscoveryModule, DiscoveryService } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { bech32 } from 'bech32';
import type { AddressInfo, Server } from 'node:net';
import { getDataSourceToken } from '@nestjs/typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { MetadataFetcher } from 'src/drep/metadata-fetcher';
import { GovernanceActionsService } from 'src/governance-actions/governance-actions.service';
import type { GatewayAction } from 'src/governance/gateway-actions';
import { CHAIN_CACHE, GatewayActions } from 'src/governance/gateway-actions';
import { GatewayVotes } from 'src/governance/gateway-votes';
import { GovernanceService } from 'src/governance/governance.service';
import { canonicalActionId } from 'src/governance/action-id';
import { GatewayGovernanceUnavailable } from 'src/blockfrost/gateway-governance';
import { type RouteDefinition, errorAnswer } from './contract';
import { PublicGovernanceActionsController } from './governance-actions.controller';
import {
  getGovernanceAction,
  listGovernanceActions,
} from './governance-actions.routes';
import { PublicApiController } from './public-api.controller';
import { Answers } from './answers';
import { openGuards } from './public-api.fixture';
import { configurePublicApi } from './public-api.http';
import { ROUTE_DEFINITION } from './public-route';
import { PUBLIC_ROUTES } from './routes';
import { hasStakeAddress, REMOVED_STAKE_ADDRESS } from './stake-address';
import { MemoryChainCache, StrictGatewayActions } from './strict-gateway';

const STAKE_HEX = `e0${'ab'.repeat(28)}`;
const STAKE = bech32.encode(
  'stake_test',
  bech32.toWords(Buffer.from(STAKE_HEX, 'hex')),
  128,
);
const TX = 'c'.repeat(64);
const ID = canonicalActionId(`${TX}#0`);
const UPDATED = '2026-12-28T10:00:00.000Z';
let updated = UPDATED;

const action = {
  id: ID,
  tx_hash: TX,
  cert_index: 0,
  governance_type: 'treasury_withdrawals',
  status: 'enacted',
  deposit: '100000000000',
  return_address: STAKE,
  submitted_epoch: 90,
  submitted_at: '2026-12-01T00:00:00Z',
  expiration: 97,
  ratified_epoch: 95,
  enacted_epoch: 96,
  dropped_epoch: null,
  expired_epoch: null,
  anchor_url: 'https://example.org/action.jsonld',
  anchor_hash: 'd'.repeat(64),
  // A column the gateway could add one day.
  internal_note: 'not for the public',
} satisfies GatewayAction & Record<string, unknown>;

const tally = {
  tallies: [
    {
      body: 'drep',
      yes: 4,
      no: 1,
      abstain: 0,
      yesStakeLovelace: '9007199254740993',
      noStakeLovelace: '70',
      abstainStakeLovelace: '0',
      yesPercentage: 71.5,
      threshold: 67,
      seatedYes: null,
      seatedNo: null,
      seatedAbstain: null,
      availability: [] as string[],
    },
  ],
  votingBodies: ['drep'],
  evaluationEpoch: 95,
  tallyState: 'final',
  bootstrapPhase: false,
  securityRelevant: false,
  notVoted: { drep: { count: 7, lovelace: '300' } },
};

type Body = { data?: unknown; issues?: unknown };

/** The gateway as `/v1` sees it: `broken` names the reads that fail. */
function fakeGateway(broken: Set<string>, rows: () => GatewayAction[]) {
  const envelope = (data: unknown, more = {}) => ({
    source: 'dbsync',
    epoch: 100,
    updated_at: updated,
    data,
    next_cursor: null,
    ...more,
  });
  const check = (read: string) => {
    if (broken.has(`${read} 404`))
      throw new GatewayGovernanceUnavailable(read, 404);
    if (broken.has(read)) throw new Error('socket hang up');
  };
  return {
    readGatewayGovernance: vi.fn(
      async (route: string, query: Record<string, string | number> = {}) => {
        await Promise.resolve();
        check(route.split('/')[0]);
        if (route === 'tip')
          return envelope({
            epoch_seconds: 86_400,
            epoch_start_time: 1_798_416_000,
          });
        if (route.startsWith('anchors/'))
          return envelope([
            {
              url: action.anchor_url,
              json_metadata: {
                body: {
                  title: `Pay ${STAKE}`,
                  abstract: `The account is ${STAKE_HEX}.`,
                  motivation: 'Why',
                  rationale: 'Because',
                },
              },
            },
          ]);
        if (query.ids !== undefined) return envelope(rows());
        return envelope(rows(), {
          pagination: {
            page: query.page,
            limit: query.limit,
            total: rows().length,
            total_pages: Math.ceil(rows().length / Number(query.limit)),
          },
          next_cursor: undefined,
        });
      },
    ),
    getProposalWithdrawals: vi.fn(async () => {
      await Promise.resolve();
      check('withdrawals');
      return [
        { stake_address: STAKE, amount: '9007199254740993' },
        { stake_address: STAKE, amount: '7' },
      ];
    }),
  };
}

describe('governance actions on /v1', () => {
  const broken = new Set<string>();
  let rows: GatewayAction[];
  let app: INestApplication;
  let origin: string;
  const tallies = vi.fn();
  let chain: ReturnType<typeof fakeGateway>;

  const get = async (path: string, headers: Record<string, string> = {}) => {
    const response = await fetch(origin + path, { headers });
    const text = await response.text();
    expect(hasStakeAddress(text)).toBe(false);
    return {
      status: response.status,
      headers: response.headers,
      body: (text ? JSON.parse(text) : null) as Body,
    };
  };

  beforeEach(async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    broken.clear();
    updated = UPDATED;
    rows = [action];
    tallies.mockResolvedValue(new Map([[ID, tally]]));
    chain = fakeGateway(broken, () => rows);
    const testing = await Test.createTestingModule({
      imports: [
        DiscoveryModule,
        ConfigModule.forRoot({
          ignoreEnvFile: true,
          ignoreEnvVars: true,
          load: [() => ({ CARDANO_NETWORK: 'preview' })],
        }),
      ],
      controllers: [PublicApiController, PublicGovernanceActionsController],
      providers: [
        Answers,
        GovernanceActionsService,
        { provide: GatewayVotes, useValue: { tallies } },
        {
          provide: GatewayActions,
          useFactory: () =>
            new StrictGatewayActions(
              chain as unknown as BlockfrostService,
              new MemoryChainCache(1_000_000),
              {} as MetadataFetcher,
            ),
        },
        {
          provide: GovernanceService,
          useValue: { getChainEpoch: () => Promise.resolve(100) },
        },
        { provide: CHAIN_CACHE, useValue: new MemoryChainCache(1_000_000) },
        {
          provide: getDataSourceToken(),
          useValue: { query: () => Promise.resolve([]) },
        },
      ],
    }).compile();
    app = testing.createNestApplication({ bodyParser: false });
    configurePublicApi(app, {
      maxRequests: 200,
      requestTimeoutMs: 5000,
      ...openGuards,
    });
    await app.listen(0, '127.0.0.1');
    origin = `http://127.0.0.1:${((app.getHttpServer() as Server).address() as AddressInfo).port}`;
  });

  afterEach(async () => {
    vi.useRealTimers();
    await app.close();
    vi.restoreAllMocks();
  });

  it('answers every defined route as defined', async () => {
    for (const { path, output, cacheSeconds, final } of PUBLIC_ROUTES) {
      const { status, headers, body } = await get(path.replace('{id}', ID));
      expect([path, status]).toEqual([path, 200]);
      // The same after the schema has picked from it again: nothing extra got out.
      expect(output.parse(body)).toEqual(body);
      expect(headers.get('cache-control')).toBe(
        // The action of these tests is enacted.
        `public, max-age=${final?.cacheSeconds ?? cacheSeconds}`,
      );
    }
  });

  it('serves no route without a definition', () => {
    const served = app
      .get(DiscoveryService)
      .getControllers()
      .flatMap(({ metatype }) => {
        const { prototype } = metatype as { prototype: Record<string, object> };
        return Object.getOwnPropertyNames(prototype)
          .map((name) => prototype[name])
          .filter((handler) => Reflect.hasMetadata(METHOD_METADATA, handler));
      });
    for (const handler of served) {
      const definition = Reflect.getMetadata(
        ROUTE_DEFINITION,
        handler,
      ) as RouteDefinition;
      expect(PUBLIC_ROUTES).toContain(definition);
      expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(
        RequestMethod.GET,
      );
      expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(
        definition.path.replace('{id}', ':id'),
      );
    }
    expect(served).toHaveLength(PUBLIC_ROUTES.length);
  });

  it('lists actions with exact amounts and no stake address', async () => {
    const { body } = await get('/v1/governance-actions?pageSize=5');
    expect(body).toEqual({
      data: [
        {
          id: ID,
          txHash: TX,
          certIndex: 0,
          type: 'treasury-withdrawal',
          title: `Pay ${REMOVED_STAKE_ADDRESS}`,
          status: 'enacted',
          statusSince: { epoch: 96, date: '2026-12-24T00:00:00.000Z' },
          submitted: { epoch: 90, date: '2026-12-01T00:00:00.000Z' },
          withdrawalLovelace: '9007199254741000',
        },
      ],
      page: { number: 1, size: 5, totalItems: 1, totalPages: 1 },
      freshness: { updatedAt: UPDATED, epoch: 100, stale: false },
    });
  });

  it('gives one action by any form of its ID', async () => {
    const answers = await Promise.all(
      [ID, TX, `${TX.toUpperCase()}%230`].map((id) =>
        get(`/v1/governance-actions/${id}`),
      ),
    );
    for (const { body } of answers) expect(body).toEqual(answers[0].body);
    const { data } = answers[0].body;
    expect(data).toMatchObject({
      id: ID,
      withdrawalLovelace: '9007199254741000',
      lastVotingEpoch: { epoch: 97, date: '2026-12-26T00:00:00.000Z' },
      ratified: { epoch: 95 },
      enacted: { epoch: 96 },
      expired: null,
      document: {
        state: 'verified',
        abstract: `The account is ${REMOVED_STAKE_ADDRESS}.`,
      },
      votes: {
        state: 'final',
        bodies: [
          {
            body: 'drep',
            yes: 4,
            didNotVote: 7,
            yesLovelace: '9007199254740993',
            didNotVoteLovelace: '300',
            yesPercent: 71.5,
            thresholdPercent: 67,
          },
        ],
      },
    });
    expect(JSON.stringify(data)).not.toContain('not for the public');
  });

  it('answers an empty list only when nothing matches', async () => {
    rows = [];
    const { status, body } = await get('/v1/governance-actions');
    expect(status).toBe(200);
    expect(body.data).toEqual([]);
    expect((await get(`/v1/governance-actions/${ID}`)).status).toBe(404);
  });

  it.each([
    ['proposals', '/v1/governance-actions'],
    ['proposals', `/v1/governance-actions/${ID}`],
    ['anchors', '/v1/governance-actions'],
    ['anchors', `/v1/governance-actions/${ID}`],
    ['withdrawals', '/v1/governance-actions'],
    ['withdrawals', `/v1/governance-actions/${ID}`],
    ['tip', '/v1/governance-actions'],
    ['tip', `/v1/governance-actions/${ID}`],
  ])('answers 503 when %s cannot be read for %s', async (read, path) => {
    broken.add(read);
    const { status, headers, body } = await get(path);
    expect(status).toBe(503);
    expect(Number(headers.get('retry-after'))).toBeGreaterThan(0);
    expect(headers.get('cache-control')).toBe('no-store');
    expect(errorAnswer.parse(body)).toEqual(body);
  });

  it('keeps no failed read', async () => {
    broken.add('proposals');
    expect((await get('/v1/governance-actions')).status).toBe(503);
    broken.clear();
    expect((await get('/v1/governance-actions')).status).toBe(200);
  });

  it('answers 304 with the same ETag until the record changes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const path = `/v1/governance-actions/${ID}`;
    rows = [{ ...action, status: 'active', enacted_epoch: null }];
    const first = await get(path);
    const etag = first.headers.get('etag');
    const again = () => get(path, { 'If-None-Match': etag });
    const later = () => vi.advanceTimersByTime(24 * 60 * 60 * 1000);

    // A newer block says nothing new about the action.
    updated = '2026-12-28T10:01:00.000Z';
    later();
    const unchanged = await again();
    expect(unchanged.status).toBe(304);
    expect(unchanged.headers.get('etag')).toBe(etag);
    expect(unchanged.headers.get('cache-control')).toMatch(/^public, max-age=/);

    tallies.mockResolvedValue(
      new Map([[ID, { ...tally, tallies: [{ ...tally.tallies[0], yes: 5 }] }]]),
    );
    later();
    const changed = await again();
    expect(changed.status).toBe(200);
    expect(changed.headers.get('etag')).not.toBe(etag);
    expect(changed.body.data).toMatchObject({
      votes: { bodies: [{ yes: 5 }] },
    });
  });

  it('reads the source once for 100 identical requests at once', async () => {
    const answers = await Promise.all(
      // The order of the inputs does not make it another question.
      Array.from({ length: 100 }, (_, n) =>
        get(
          `/v1/governance-actions?${n % 2 ? 'page=1&pageSize=7' : 'pageSize=7'}`,
        ),
      ),
    );
    expect(new Set(answers.map(({ status }) => status))).toEqual(
      new Set([200]),
    );
    const lists = chain.readGatewayGovernance.mock.calls.filter(
      ([route, query]) => route === 'proposals' && query?.ids === undefined,
    );
    expect(lists).toHaveLength(1);
  });

  it('says how long is left of an answer it kept', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    await get('/v1/governance-actions');
    vi.advanceTimersByTime(45_000);
    const { headers } = await get('/v1/governance-actions');
    expect(headers.get('cache-control')).toBe('public, max-age=15');
  });

  it.each([
    ['is open', { status: 'active', enacted_epoch: null }, {}],
    ['has votes that can still change', {}, { tallyState: 'open' }],
  ])('keeps an action for a minute when it %s', async (_, row, votes) => {
    rows = [{ ...action, ...row }];
    tallies.mockResolvedValue(new Map([[ID, { ...tally, ...votes }]]));
    const { headers } = await get(`/v1/governance-actions/${ID}`);
    expect(headers.get('cache-control')).toBe('public, max-age=60');
  });

  it.each(['utm_source', 'constructor'])(
    'answers ?%s, which it does not know, but shared caches must not keep it',
    async (name) => {
      const plain = await get('/v1/governance-actions');
      const { status, headers, body } = await get(
        `/v1/governance-actions?${name}=x`,
      );
      expect(status).toBe(200);
      expect(body).toEqual(plain.body);
      expect(headers.get('cache-control')).toMatch(/^private, max-age=/);
    },
  );

  it('says so when the gateway has no document for an action', async () => {
    broken.add('anchors 404');
    const { status, headers, body } = await get(`/v1/governance-actions/${ID}`);
    expect(status).toBe(200);
    expect(body.data).toMatchObject({
      title: null,
      document: {
        state: 'unavailable',
        url: action.anchor_url,
        abstract: null,
      },
    });
    // It may still be found.
    expect(headers.get('cache-control')).toBe('public, max-age=60');
  });

  it.each([
    ['at all', null],
    ['with the committee', 'committee_membership_unavailable'],
    ['with their thresholds', 'protocol_version_unavailable'],
  ])('answers 503 when the votes cannot be read %s', async (_, reason) => {
    const read = reason && {
      ...tally,
      tallies: [{ ...tally.tallies[0], availability: [reason] }],
    };
    tallies.mockResolvedValue(new Map([[ID, read]]));
    expect((await get(`/v1/governance-actions/${ID}`)).status).toBe(503);
  });

  it.each([
    ['page=0', 'page'],
    ['page=x', 'page'],
    ['pageSize=51', 'pageSize'],
    ['status=open', 'status'],
    ['type=treasury', 'type'],
    ['sort=random', 'sort'],
  ])('refuses ?%s and names the input', async (query, name) => {
    const { status, headers, body } = await get(
      `/v1/governance-actions?${query}`,
    );
    expect(status).toBe(400);
    expect(headers.get('cache-control')).toBe('no-store');
    expect(errorAnswer.parse(body)).toEqual(body);
    expect(body.issues).toEqual([
      expect.objectContaining({ location: 'query', path: name }),
    ]);
  });

  it('refuses an ID of another kind, and a path that cannot be read', async () => {
    for (const id of ['drep1abc', 'not-an-id', '%E0%A4%A']) {
      const { status, body } = await get(`/v1/governance-actions/${id}`);
      expect([id, status]).toEqual([id, 400]);
      expect(errorAnswer.parse(body)).toEqual(body);
    }
  });

  it.each([
    `/v1/governance-actions/${STAKE}`,
    `/v1/governance-actions?q=${STAKE}`,
    `/v1/governance-actions?q=${STAKE_HEX}`,
    `/v1/governance-actions?unknown=${STAKE.replace('stake', '%73take')}`,
    `/v1/governance-actions?q=${STAKE.replace('stake', '%73take')}&x=%`,
    `/v1/accounts/${STAKE}`,
  ])('refuses a stake address in %s', async (path) => {
    const { status, body } = await get(path);
    expect(status).toBe(400);
    expect(errorAnswer.parse(body)).toEqual(body);
  });

  it('drops a field that its schema does not name', async () => {
    const service = app.get(GovernanceActionsService);
    const page = await service.list(listGovernanceActions.query.parse({}));
    vi.spyOn(service, 'list').mockResolvedValue({
      ...page,
      secret: 'x',
      data: page.data.map((row) => ({ ...row, secret: 'x' })),
    } as never);
    const { body } = await get('/v1/governance-actions');
    expect(JSON.stringify(body)).not.toContain('secret');
    // The schema does it, even for a handler that returns too much.
    const example = getGovernanceAction.example.answer;
    expect(
      getGovernanceAction.output.parse({
        ...example,
        secret: 'x',
        data: { ...example.data, depositReturnAddress: STAKE },
      }),
    ).toEqual(example);
  });
});
