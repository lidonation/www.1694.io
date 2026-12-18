import { describe, it, expect, vi } from 'vitest';
import { HttpService } from '@nestjs/axios';
import { HttpException, Logger } from '@nestjs/common';
import { RequestBudget, ProviderDeferred } from './request-budget';
import { ConfigService } from '@nestjs/config';
import { of, throwError } from 'rxjs';
import { BlockfrostService } from './blockfrost.service';
import { GatewayGovernanceUnavailable } from './gateway-governance';

const wire = (data: unknown, network = 'preview') => ({
  source: 'dbsync',
  network,
  history: 'verified',
  freshness: 'current',
  epoch: 1200,
  slot: 2400,
  block_height: null,
  updated_at: '2026-02-06T00:00:20Z',
  data,
});

const gateway =
  'http://koios-gateway-preview-koios-gateway.koios-gateway.svc.cluster.local/api/v0';
const settings = {
  CARDANO_NETWORK: 'preview',
  CARDANO_API_URL: `${gateway}/`,
  CARDANO_API_PROJECT_ID: 'gateway-key',
};

function setup(overrides: Record<string, string> = {}) {
  const config = new ConfigService({ ...settings, ...overrides });
  const http = { get: vi.fn(), post: vi.fn() };
  const classifier = new RequestBudget(config);
  const budget = {
    scope: vi.fn(() => 'shared'),
    acquire: vi.fn(async () => undefined),
    failure: vi.fn((scope: string, error: unknown) =>
      classifier.failure(scope, error),
    ),
  };
  const service = new BlockfrostService(
    config,
    http as unknown as HttpService,
    budget as any,
  );
  return { service, http, budget };
}

describe('Cardano gateway routing', () => {
  it('defers the failing gateway request but still dispatches the next local read', async () => {
    const config = new ConfigService({
      ...settings,
      CARDANO_NETWORK: 'preview',
      CARDANO_DAILY_LIMIT: '1',
      CARDANO_BATCH_DAILY_LIMIT: '1',
    });
    // A limit of 1 is only a kill switch: requests are never counted.
    const budget = new RequestBudget(config);
    const tip = {
      ...wire({}),
      epoch: 1504,
      block_height: 4937351,
      slot: 1,
      updated_at: '2026-12-07T21:51:30Z',
      data: { network: 'preview' },
    };
    const http = {
      get: vi
        .fn()
        .mockReturnValueOnce(
          throwError(() => ({
            response: { status: 429, headers: { 'retry-after': '120' } },
          })),
        )
        .mockReturnValueOnce(of({ data: tip })),
    };
    const service = new BlockfrostService(
      config,
      http as unknown as HttpService,
      budget,
    );
    await expect(service.getLatestEpoch()).rejects.toMatchObject({
      reason: 'throttle',
      status: 429,
    });
    await expect(service.readGatewayGovernance('tip')).resolves.toEqual(tip);
    expect(http.get).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['getLatestBlock', [], '/blocks/latest'],
    ['getLatestEpoch', [], '/epochs/latest'],
    ['getEpochParameters', [], '/epochs/latest/parameters'],
    ['getEpochParameters', [12], '/epochs/12/parameters'],
    ['getAddressUtxos', ['addr_test1'], '/addresses/addr_test1/utxos'],
    ['getDRepInfo', ['drep1'], '/governance/dreps/drep1'],
    [
      'getAllDRepsWithPagination',
      [2, 50, 'desc'],
      '/governance/dreps?page=2&count=50&order=desc',
    ],
    [
      'getProposalVotes',
      ['hash', 3, 2, 50, 'asc'],
      '/governance/proposals/hash/3/votes?page=2&count=50&order=asc',
    ],
    ['getTransaction', ['hash'], '/txs/hash'],
    ['getPool', ['pool1fixture'], '/pools/pool1fixture'],
    [
      'getPoolUpdates',
      ['pool1fixture'],
      '/pools/pool1fixture/updates?order=desc&count=1',
    ],
    [
      'getPoolRetirements',
      ['ab'.repeat(32)],
      `/txs/${'ab'.repeat(32)}/pool_retires`,
    ],
    [
      'getAddressUtxos',
      ['addr_test1', 2],
      '/addresses/addr_test1/utxos?page=2',
    ],
  ] as const)(
    'routes %s through the authenticated gateway without changing its response',
    async (method, args, endpoint) => {
      const { service, http } = setup();
      const payload =
        method === 'getDRepInfo'
          ? { amount: '9007199254740993' }
          : method === 'getPool'
            ? { retirement: [] }
            : endpoint.startsWith('/epochs/')
              ? { epoch: 1200 }
              : [{ amount: '9007199254740993', tx_hash: 'hash' }];
      const contract =
        endpoint.startsWith('/epochs/') ||
        endpoint.startsWith('/governance/') ||
        endpoint.startsWith('/metadata/');
      http.get.mockReturnValue(
        of({ data: contract ? wire(payload) : payload }),
      );
      // A heterogeneous table exercises the same transport contract for each public method.
      const call = service[method] as (
        ...params: (string | number)[]
      ) => Promise<unknown>;
      await expect(call.apply(service, [...args])).resolves.toBe(payload);
      expect(http.get).toHaveBeenCalledTimes(1);
      expect(http.get).toHaveBeenCalledWith(
        `${gateway}${endpoint}`,
        expect.objectContaining({ headers: { project_id: 'gateway-key' } }),
      );
    },
  );

  it('adapts vote-record freshness and anchor evidence from native envelopes', async () => {
    const { service, http } = setup();
    http.get
      .mockReturnValueOnce(of({ data: wire({ rows: [], total_items: 0 }) }))
      .mockReturnValueOnce(of({ data: wire({ known: false }) }));
    await expect(
      service.getGatewayDrepVotingData('drep-voting-record', '', 'drep1test'),
    ).resolves.toEqual({
      rows: [],
      total_items: 0,
      epoch: 1200,
      updated_at: '2026-02-06T00:00:20Z',
      history: 'verified',
    });
    await expect(
      service.getGatewayDrepVotingData('drep-vote-anchor', ''),
    ).resolves.toEqual({ known: false, history: 'verified' });
  });

  it.each(['drep-voting-record', 'drep-vote-anchor'] as const)(
    'preserves indexed coverage for %s without trusting coverage from the payload',
    async (route) => {
      const { service, http } = setup();
      http.get.mockReturnValue(
        of({
          data: {
            ...wire({ known: true, history: 'verified' }),
            history: 'unverified',
          },
        }),
      );
      await expect(
        service.getGatewayDrepVotingData(route, ''),
      ).resolves.toMatchObject({
        known: true,
        history: 'unverified',
      });
    },
  );

  it('accepts a stale indexed tip: the gateway labels it, the app decides', async () => {
    const { service, http } = setup();
    http.get.mockReturnValue(
      of({ data: { ...wire({ known: true }), freshness: 'stale' } }),
    );
    await expect(
      service.getGatewayDrepVotingData('drep-vote-anchor', ''),
    ).resolves.toMatchObject({ known: true });
  });

  it.each([
    { network: 'mainnet' },
    { freshness: 'unknown' },
    { freshness: undefined },
    { source: 'koios' },
    { data: null },
    { data: [] },
    { history: 'unknown' },
    { slot: -1 },
  ])('rejects invalid indexed vote provenance: %j', async (override) => {
    const { service, http } = setup();
    http.get.mockReturnValue(
      of({
        data: { ...wire({ known: true }), history: 'unverified', ...override },
      }),
    );
    await expect(
      service.getGatewayDrepVotingData('drep-vote-anchor', ''),
    ).rejects.toMatchObject({ status: 503 });
  });

  it('lets the caller signal set the governance read deadline', async () => {
    const { service, http } = setup();
    http.get.mockReturnValue(of({ data: wire({}) }));
    const options = () =>
      http.get.mock.calls.at(-1)?.[1] as {
        timeout: number;
        signal?: AbortSignal;
      };
    await service.readGatewayGovernance('note-keys').catch(() => undefined);
    expect(options().timeout).toBe(8_000);
    const signal = AbortSignal.timeout(20_000);
    await service
      .readGatewayGovernance('note-keys', {}, signal)
      .catch(() => undefined);
    // Never shorter than the caller's own deadline.
    expect(options().signal).toBe(signal);
    expect(options().timeout).toBeGreaterThanOrEqual(20_000);
  });

  it('does not relax verified history on unrelated governance routes', async () => {
    const { service, http } = setup();
    http.get.mockReturnValue(
      of({ data: { ...wire({}), history: 'unverified' } }),
    );
    await expect(
      service.readGatewayGovernance('note-keys'),
    ).rejects.toMatchObject({ status: 200 });
  });

  it('distinguishes a contract not_found from an ordinary HTTP 404', async () => {
    const { service, http } = setup();
    http.get
      .mockReturnValueOnce(
        throwError(() => ({
          response: {
            status: 404,
            data: { status_code: 404, code: 'not_found' },
          },
        })),
      )
      .mockReturnValueOnce(
        throwError(() => ({ response: { status: 404, data: {} } })),
      );
    await expect(
      service.readGatewayGovernance('note-keys'),
    ).rejects.toMatchObject({ status: 404, code: 'not_found' });
    await expect(
      service.readGatewayGovernance('note-keys'),
    ).rejects.toMatchObject({ status: 404, code: undefined });
  });

  it('reports a failed gateway vote record as unavailable', async () => {
    const { service, http, budget } = setup();
    http.get.mockReturnValue(throwError(() => ({ response: { status: 503 } })));
    await expect(
      service.getGatewayDrepVotingData(
        'drep-voting-record',
        'limit=5&offset=0',
        'drep1test',
      ),
    ).rejects.toMatchObject({ status: 503 });
    expect(http.get).toHaveBeenCalledExactlyOnceWith(
      `${new URL(gateway).origin}/api/v2/governance/drep-voting-record/drep1test?limit=5&offset=0`,
      expect.objectContaining({
        headers: { project_id: 'gateway-key' },
        maxRedirects: 0,
      }),
    );
    expect(budget.acquire).toHaveBeenCalledExactlyOnceWith('shared', false);
  });

  it('keeps the gateway status of an unknown DRep behind the 503, without an outage warning', async () => {
    const { service, http } = setup();
    const warn = vi.spyOn(Logger.prototype, 'warn');
    http.get.mockReturnValue(throwError(() => ({ response: { status: 404 } })));
    await expect(
      service.getGatewayDrepVotingData(
        'drep-voting-record',
        'limit=5&offset=0',
        'drep1test',
      ),
    ).rejects.toMatchObject({
      status: 503,
      cause: { route: 'drep-voting-record', status: 404 },
    });
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it.each([
    ['a busy reader', { response: { status: 503 } }],
    ['a timeout', { code: 'ECONNABORTED' }],
    ['an authentication failure', { response: { status: 403 } }],
  ])(
    'does not defer other Cardano reads after %s on the vote record',
    async (_case, failure) => {
      const { service, http, budget } = setup();
      http.get.mockReturnValue(throwError(() => failure));
      await expect(
        service.getGatewayDrepVotingData('drep-vote-anchor', 'url=x&hash=y'),
      ).rejects.toMatchObject({ status: 503 });
      expect(budget.failure).not.toHaveBeenCalled();
    },
  );

  it('keeps a rejected vote-record request a client error', async () => {
    const { service, http, budget } = setup();
    http.get.mockReturnValue(throwError(() => ({ response: { status: 400 } })));
    await expect(
      service.getGatewayDrepVotingData(
        'drep-voting-record',
        'limit=5&offset=0',
        'drep1test',
      ),
    ).rejects.toMatchObject({ status: 400 });
    expect(budget.failure).not.toHaveBeenCalled();
  });

  it('accepts a permitted provider epoch without borrowing a db-sync tip', async () => {
    const { service, http } = setup();
    http.get.mockReturnValue(
      of({
        data: {
          source: 'koios',
          network: 'preview',
          history: 'unknown',
          freshness: 'unknown',
          epoch: null,
          block_height: null,
          slot: null,
          updated_at: null,
          data: { epoch: 1200 },
        },
      }),
    );
    await expect(service.getLatestEpoch()).resolves.toEqual({ epoch: 1200 });
  });

  it('keeps CBOR submission binary and authenticated', async () => {
    const { service, http } = setup();
    http.post.mockReturnValue(of({ data: 'txhash' }));
    await expect(service.submitTransaction('a100')).resolves.toBe('txhash');
    expect(http.post).toHaveBeenCalledWith(
      `${gateway}/tx/submit`,
      Buffer.from('a100', 'hex'),
      expect.objectContaining({
        headers: {
          project_id: 'gateway-key',
          'Content-Type': 'application/cbor',
        },
      }),
    );
  });

  it.each([-1, 1.5, NaN, Infinity])(
    'rejects invalid historical epoch %s before I/O',
    async (epoch) => {
      const { service, http } = setup();
      await expect(service.getEpochParameters(epoch)).rejects.toMatchObject({
        status: 400,
      });
      expect(http.get).not.toHaveBeenCalled();
    },
  );

  it.each([
    [
      'quota',
      { response: { status: 402, data: 'sensitive quota payload' } },
      402,
      'quota',
      1,
    ],
    [
      'rate limit',
      { response: { status: 429, data: 'sensitive rate payload' } },
      429,
      'throttle',
      1,
    ],
    [
      'authentication',
      { response: { status: 403, data: 'sensitive auth payload' } },
      403,
      'authentication',
      1,
    ],
    [
      'upstream',
      { response: { status: 503, data: 'sensitive upstream payload' } },
      503,
      'transient',
      3,
    ],
    [
      'transport',
      { code: 'ECONNRESET', message: 'sensitive transport payload' },
      503,
      'transient',
      3,
    ],
    [
      'not found',
      { response: { status: 404, data: 'sensitive missing payload' } },
      404,
      undefined,
      1,
    ],
  ] as const)(
    'classifies a gateway %s failure without leaking its payload',
    async (_name, error, status, reason, attempts) => {
      vi.useFakeTimers();
      try {
        const { service, http, budget } = setup();
        http.get.mockReturnValue(throwError(() => error));
        const result = service.getLatestEpoch().catch((e: unknown) => e);
        await vi.runAllTimersAsync();
        const failure = await result;
        expect(failure).toBeInstanceOf(HttpException);
        expect(failure).toMatchObject({ status });
        if (reason) {
          expect(failure).toBeInstanceOf(ProviderDeferred);
          expect(failure).toMatchObject({ reason, scope: 'shared' });
        }
        expect(JSON.stringify(failure)).not.toContain('sensitive');
        expect(http.get).toHaveBeenCalledTimes(attempts);
        expect(
          http.get.mock.calls.every(
            ([url]) => url === `${gateway}/epochs/latest`,
          ),
        ).toBe(true);
        expect(budget.acquire).toHaveBeenCalledTimes(attempts);
        expect(budget.acquire).toHaveBeenCalledWith('shared', false);
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it.each([402, 429, 503, 'timeout'] as const)(
    'does not retry or fail over a CBOR submission after %s',
    async (status) => {
      const { service, http, budget } = setup();
      http.post.mockReturnValue(
        throwError(() => ({
          code: 'ETIMEDOUT',
          response: typeof status === 'number' ? { status } : undefined,
        })),
      );
      const failure = await service
        .submitTransaction('a100')
        .catch((e: unknown) => e);
      if (status === 503 || status === 'timeout') {
        expect(failure).toMatchObject({
          status: 503,
          response: { code: 'SUBMISSION_OUTCOME_UNKNOWN' },
        });
      } else {
        expect(failure).toMatchObject({ status });
      }
      expect(http.post).toHaveBeenCalledTimes(1);
      expect(budget.acquire).toHaveBeenCalledTimes(1);
    },
  );

  it.each(['CARDANO_API_URL', 'CARDANO_API_PROJECT_ID'])(
    'refuses to start without %s',
    (key) => {
      expect(() => setup({ [key]: '' })).toThrow(
        'CARDANO_API_URL and CARDANO_API_PROJECT_ID are required: chain data comes only from the Cardano gateway',
      );
    },
  );

  it.each([
    '/api/v0',
    'not-a-url',
    'ftp://gateway.test/api/v0',
    'https://user:password@gateway.test/api/v0',
    'https://gateway.test/api/v0?token=hidden',
    'https://gateway.test/api/v0#ignored',
  ])('rejects an unsafe gateway base URL: %s', (url) => {
    expect(() => setup({ CARDANO_API_URL: url })).toThrow(
      'CARDANO_API_URL must be an HTTP(S) base URL without credentials, query or fragment',
    );
  });

  it('trims gateway configuration without changing endpoint paths', async () => {
    const { service, http } = setup({
      CARDANO_API_URL: `  ${gateway}///  `,
      CARDANO_API_PROJECT_ID: '  gateway-key  ',
    });
    http.get.mockReturnValue(of({ data: wire({ epoch: 500 }) }));
    await service.getLatestEpoch();
    expect(http.get).toHaveBeenCalledWith(
      `${gateway}/epochs/latest`,
      expect.objectContaining({ headers: { project_id: 'gateway-key' } }),
    );
  });
});
describe('gateway DRep profile transport', () => {
  it('reads both profile resources by default through the configured gateway', async () => {
    const { service, http, budget } = setup();
    const drepId = `drep1${'q'.repeat(53)}`;
    const signal = new AbortController().signal;
    const payload = { drep_id: drepId };
    const error = { response: { status: 404 } };
    http.get
      .mockReturnValueOnce(of({ data: wire(payload) }))
      .mockReturnValueOnce(throwError(() => error));
    await expect(
      service.readGatewayDrepProfile(drepId, 'detail', signal),
    ).resolves.toBe(payload);
    await expect(
      service.readGatewayDrepProfile(drepId, 'metadata', signal),
    ).rejects.toBe(error);
    const options = expect.objectContaining({
      headers: { project_id: 'gateway-key' },
      signal,
      maxRedirects: 0,
      maxContentLength: expect.any(Number),
    });
    expect(http.get.mock.calls).toEqual([
      [`${gateway}/governance/dreps/${drepId}`, options],
      [`${gateway}/governance/dreps/${drepId}/metadata`, options],
    ]);
    expect(budget.acquire).toHaveBeenCalledTimes(2);
    expect(budget.failure).not.toHaveBeenCalled();
  });

  it('passes an upstream 503 through without charging the provider budget', async () => {
    const { service, http, budget } = setup();
    const upstream = { response: { status: 503 } };
    http.get.mockReturnValue(throwError(() => upstream));
    await expect(
      service.readGatewayDrepProfile(
        `drep1${'q'.repeat(53)}`,
        'detail',
        new AbortController().signal,
      ),
    ).rejects.toBe(upstream);
    expect(http.get).toHaveBeenCalledOnce();
    expect(budget.failure).not.toHaveBeenCalled();
  });

  it('does not spend request budget once the profile read has timed out', async () => {
    const { service, http, budget } = setup();
    const controller = new AbortController();
    controller.abort();
    await expect(
      service.readGatewayDrepProfile(
        `drep1${'q'.repeat(53)}`,
        'detail',
        controller.signal,
      ),
    ).rejects.toThrow();
    expect(budget.acquire).not.toHaveBeenCalled();
    expect(http.get).not.toHaveBeenCalled();
  });

  it('does not dispatch profile reads on an unsafe ID', async () => {
    const { service, http, budget } = setup();
    await expect(
      service.readGatewayDrepProfile(
        'drep1test/metadata',
        'detail',
        new AbortController().signal,
      ),
    ).rejects.toBeInstanceOf(GatewayGovernanceUnavailable);
    expect(http.get).not.toHaveBeenCalled();
    expect(budget.acquire).not.toHaveBeenCalled();
  });
});

describe('pool metadata read', () => {
  const pool = 'pool1pu5jlj4q9w9jlxeu370a3c9myx47md5j5m2str0naunn2q3lkdy';

  it("reads a pool's metadata item from the gateway", async () => {
    const { service, http } = setup();
    http.get.mockReturnValue(
      of({
        data: wire({ pool_id: pool, name: 'Ada Pool Party', ticker: 'PARTY' }),
      }),
    );
    await expect(service.getPoolMetadata(pool)).resolves.toMatchObject({
      name: 'Ada Pool Party',
      ticker: 'PARTY',
    });
    expect(http.get.mock.calls[0][0]).toBe(`${gateway}/pools/${pool}/metadata`);
  });

  it.each([`${pool}/../x`, 'pool1short', `drep1${pool.slice(5)}`])(
    'does not dispatch on an unsafe pool ID %s',
    async (id) => {
      const { service, http } = setup();
      await expect(service.getPoolMetadata(id)).rejects.toMatchObject({
        status: 400,
      });
      expect(http.get).not.toHaveBeenCalled();
    },
  );
});

describe('native gateway governance reads', () => {
  const tip = {
    ...wire({}),
    epoch: 1200,
    block_height: 2000,
    slot: 100,
    updated_at: '2026-02-06T00:00:20Z',
    data: { epoch: 1200 },
  };
  it('reads /api/v2/governance on the gateway origin with the gateway key', async () => {
    const { service, http, budget } = setup();
    http.get.mockReturnValue(of({ data: tip }));
    await expect(
      service.readGatewayGovernance('committee', { epoch: 1200 }),
    ).resolves.toBe(tip);
    expect(http.get).toHaveBeenCalledWith(
      `${new URL(gateway).origin}/api/v2/governance/committee?epoch=1200`,
      expect.objectContaining({ headers: { project_id: 'gateway-key' } }),
    );
    expect(budget.acquire).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      'a 503 from a switched-off route',
      () => throwError(() => ({ response: { status: 503 } })),
    ],
    [
      'a passthrough answer that is not a db-sync envelope',
      () => of({ data: { epoch: 1200 } }),
    ],
  ])(
    'reports %s as unavailable without deferring other reads',
    async (_, reply) => {
      const { service, http, budget } = setup();
      http.get.mockReturnValue(reply());
      await expect(service.readGatewayGovernance('tip')).rejects.toBeInstanceOf(
        GatewayGovernanceUnavailable,
      );
      expect(budget.failure).not.toHaveBeenCalled();
    },
  );

  it.each([
    [undefined, null],
    ['preprod', null],
    ['preview', 'preview'],
    ['mainnet', 'mainnet'],
  ])(
    'serves the native directory only on a supported network (%s)',
    (network, expected) => {
      expect(
        setup({ CARDANO_NETWORK: network ?? '' }).service
          .gatewayDrepDirectorySnapshotNetwork,
      ).toBe(expected);
    },
  );

  it('encodes search action references and accepts a nullable indexed height', async () => {
    const { service, http, budget } = setup();
    const reply = { ...tip, data: [], next_cursor: null, block_height: null };
    const q = `${'a'.repeat(64)}#256`;
    http.get.mockReturnValue(of({ data: reply }));
    await expect(service.readGatewayGovernance('search', { q })).resolves.toBe(
      reply,
    );
    expect(http.get).toHaveBeenCalledWith(
      `${new URL(gateway).origin}/api/v2/governance/search?q=${'a'.repeat(64)}%23256`,
      expect.objectContaining({ headers: { project_id: 'gateway-key' } }),
    );
    await expect(service.readGatewayGovernance('tip')).resolves.toBe(reply);
    expect(budget.failure).not.toHaveBeenCalled();
  });

  it('encodes repeated survey owners as separate query values', async () => {
    const { service, http } = setup();
    const owner = ['a'.repeat(56), 'b'.repeat(56)];
    const data = { ...tip, data: [], next_cursor: null };
    http.get.mockReturnValue(of({ data }));
    await expect(
      service.readGatewayGovernance('surveys', {
        owner,
        limit: 100,
        after: undefined,
      }),
    ).resolves.toBe(data);
    expect(http.get).toHaveBeenCalledWith(
      `${new URL(gateway).origin}/api/v2/governance/surveys?owner=${owner[0]}&owner=${owner[1]}&limit=100`,
      expect.any(Object),
    );
  });

  it('accepts a cursorless envelope only on supported numbered routes', async () => {
    const { service, http } = setup();
    const reply = {
      ...tip,
      data: [],
      pagination: { page: 5, limit: 10, total: 0, total_pages: 0 },
      snapshot: 'pin',
    };
    http.get.mockReturnValue(of({ data: reply }));
    await expect(
      service.readGatewayGovernance('search', { q: 'ab', page: 5, limit: 10 }),
    ).resolves.toBe(reply);
    await expect(
      service.readGatewayGovernance('search', { q: 'ab' }),
    ).rejects.toBeInstanceOf(GatewayGovernanceUnavailable);
    await expect(
      service.readGatewayGovernance('proposals', { page: 5, limit: 10 }),
    ).resolves.toBe(reply);
    await expect(
      service.readGatewayGovernance('proposals', {
        ids: `${'a'.repeat(64)}#0`,
      }),
    ).rejects.toBeInstanceOf(GatewayGovernanceUnavailable);
    await expect(
      service.readGatewayGovernance('votes', { page: 5 }),
    ).rejects.toBeInstanceOf(GatewayGovernanceUnavailable);
  });

  it('accepts indexed treasury donations only with an explicit continuation', async () => {
    const { service, http } = setup();
    const page = { ...tip, history: 'unverified', data: [], next_cursor: null };
    http.get.mockReturnValueOnce(of({ data: page }));
    http.get.mockReturnValueOnce(
      of({ data: { ...page, next_cursor: undefined } }),
    );
    await expect(
      service.readGatewayGovernance('treasury/donations'),
    ).resolves.toBe(page);
    await expect(
      service.readGatewayGovernance('treasury/donations'),
    ).rejects.toBeInstanceOf(GatewayGovernanceUnavailable);
  });

  it("accepts the search contract's unverified history on search only", async () => {
    const { service, http } = setup();
    const cursor = { ...tip, history: 'unverified', next_cursor: null };
    const numbered = {
      ...tip,
      history: 'unverified',
      pagination: { page: 1, limit: 10, total: 0, total_pages: 0 },
      snapshot: 'pin',
    };
    http.get
      .mockReturnValueOnce(of({ data: cursor }))
      .mockReturnValueOnce(of({ data: numbered }))
      .mockReturnValueOnce(of({ data: { ...cursor, freshness: 'unknown' } }))
      .mockReturnValueOnce(of({ data: cursor }));
    await expect(
      service.readGatewayGovernance('search', { q: 'ab' }),
    ).resolves.toBe(cursor);
    await expect(
      service.readGatewayGovernance('search', { q: 'ab', page: 1 }),
    ).resolves.toBe(numbered);
    await expect(
      service.readGatewayGovernance('search', { q: 'ab' }),
    ).rejects.toBeInstanceOf(GatewayGovernanceUnavailable);
    await expect(
      service.readGatewayGovernance('proposals'),
    ).rejects.toBeInstanceOf(GatewayGovernanceUnavailable);
  });

  it("accepts an action turnout's unverified history", async () => {
    const { service, http } = setup();
    const turnout = {
      ...tip,
      history: 'unverified',
      data: { id: 'x', proposed_epoch: 1, closed_epoch: null, points: [] },
    };
    http.get.mockReturnValue(of({ data: turnout }));
    await expect(
      service.readGatewayGovernance(`proposals/${'ab'.repeat(32)}/0/turnout`),
    ).resolves.toBe(turnout);
  });

  it("accepts an action voters page's unverified history, but not the tally's", async () => {
    const { service, http } = setup();
    const page = {
      ...tip,
      history: 'unverified',
      data: [],
      pagination: { page: 1, limit: 10, total: 0, total_pages: 0 },
      counts: { yes: 0, no: 0, abstain: 0 },
    };
    http.get.mockReturnValue(of({ data: page }));
    const action = `proposals/${'ab'.repeat(32)}/0`;
    await expect(
      service.readGatewayGovernance(`${action}/voters`, { page: 1 }),
    ).resolves.toBe(page);
    await expect(
      service.readGatewayGovernance(`${action}/tally`),
    ).rejects.toBeInstanceOf(GatewayGovernanceUnavailable);
  });

  it.each([
    ['wrong network', { network: 'mainnet', next_cursor: null }],
    ['unknown freshness', { freshness: 'unknown', next_cursor: null }],
    ['unverified history', { history: 'unverified', next_cursor: null }],
    ['missing continuation', {}],
  ])('does not publish a votes page with %s', async (_, fields) => {
    const { service, http } = setup();
    http.get.mockReturnValue(of({ data: { ...wire([]), ...fields } }));
    await expect(service.readGatewayGovernance('votes')).rejects.toBeInstanceOf(
      GatewayGovernanceUnavailable,
    );
  });

  it('publishes a votes page read at a stale tip', async () => {
    const { service, http } = setup();
    const page = { ...wire([]), freshness: 'stale', next_cursor: null };
    http.get.mockReturnValue(of({ data: page }));
    await expect(service.readGatewayGovernance('votes')).resolves.toBe(page);
  });

  it('passes the directory deadline and encodes opaque tokens on the internal gateway', async () => {
    const { service, http, budget } = setup();
    http.get.mockReturnValue(of({ data: tip }));
    const controller = new AbortController();
    await expect(
      service.readGatewayGovernance(
        'drep-directory/figures',
        { snapshot: 'a+b==' },
        controller.signal,
      ),
    ).resolves.toBe(tip);
    expect(http.get).toHaveBeenCalledExactlyOnceWith(
      `${new URL(gateway).origin}/api/v2/governance/drep-directory/figures?snapshot=a%2Bb%3D%3D`,
      expect.objectContaining({
        headers: { project_id: 'gateway-key' },
        signal: controller.signal,
        maxRedirects: 0,
      }),
    );
    controller.abort();
    await expect(
      service.readGatewayGovernance('drep-directory', {}, controller.signal),
    ).rejects.toThrow();
    expect(budget.acquire).toHaveBeenCalledOnce();
    expect(http.get).toHaveBeenCalledOnce();
  });
});
