import { describe, it, expect, vi } from 'vitest';
import { HttpService } from '@nestjs/axios';
import { HttpException } from '@nestjs/common';
import { RequestBudget, ProviderDeferred } from './request-budget';
import { ConfigService } from '@nestjs/config';
import { of, throwError } from 'rxjs';
import { BlockfrostService } from './blockfrost.service';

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

describe('native governance reads', () => {
  const page = { ...wire([]), next_cursor: null };

  it('reads a filtered page once, with the gateway key', async () => {
    const { service, http, budget } = setup();
    http.get.mockReturnValue(of({ data: page }));
    await expect(
      service.readGatewayGovernance('proposals', {
        status: 'voting_open',
        after: undefined,
      }),
    ).resolves.toEqual(page);
    expect(budget.acquire).toHaveBeenCalledTimes(1);
    expect(http.get).toHaveBeenCalledExactlyOnceWith(
      `${new URL(gateway).origin}/api/v2/governance/proposals?status=voting_open`,
      expect.objectContaining({
        headers: { project_id: 'gateway-key' },
        maxRedirects: 0,
      }),
    );
  });

  it('reports a failure with its code and never defers other Cardano reads', async () => {
    const { service, http, budget } = setup();
    http.get.mockReturnValue(
      throwError(() => ({
        response: { status: 503, data: { status_code: 503, code: 'busy' } },
      })),
    );
    await expect(
      service.readGatewayGovernance('surveys'),
    ).rejects.toMatchObject({ route: 'surveys', status: 503, code: 'busy' });
    expect(budget.failure).not.toHaveBeenCalled();
  });

  it.each([
    ['another network', { ...page, network: 'mainnet' }],
    ['a page without its continuation', wire([])],
  ])('refuses %s', async (_, data) => {
    const { service, http } = setup();
    http.get.mockReturnValue(of({ data }));
    await expect(
      service.readGatewayGovernance('proposals'),
    ).rejects.toMatchObject({ route: 'proposals', status: 200 });
  });
});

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
    const http = {
      get: vi
        .fn()
        .mockReturnValueOnce(
          throwError(() => ({
            response: { status: 429, headers: { 'retry-after': '120' } },
          })),
        )
        .mockReturnValueOnce(of({ data: { epoch: 1504 } })),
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
    await expect(service.getLatestBlock()).resolves.toEqual({ epoch: 1504 });
    expect(http.get).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['getLatestBlock', [], '/blocks/latest'],
    ['getLatestEpoch', [], '/epochs/latest'],
    ['getEpochParameters', [], '/epochs/latest/parameters'],
    ['getEpochParameters', [1200], '/epochs/1200/parameters'],
    ['getEpoch', [1200], '/epochs/1200'],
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
    [
      'getProposalWithdrawals',
      ['hash', 3, 2],
      '/governance/proposals/hash/3/withdrawals?page=2&count=100&order=asc',
    ],
    ['getTransaction', ['hash'], '/txs/hash'],
    [
      'getTransactionsByMetadataLabel',
      ['16941'],
      '/metadata/txs/labels/16941?page=1&count=100&order=desc',
    ],
    ['getTransactionCbor', ['hash'], '/txs/hash/cbor'],
    ['getBlock', ['block'], '/blocks/block'],
  ] as const)(
    'routes %s through the authenticated gateway without changing its response',
    async (method, args, endpoint) => {
      const { service, http } = setup();
      const payload =
        method === 'getDRepInfo'
          ? { amount: '9007199254740993' }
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
        expect.objectContaining({
          headers: {
            project_id: 'gateway-key',
            ...(method === 'getTransactionsByMetadataLabel' && {
              'Accept-Encoding': 'identity',
            }),
          },
        }),
      );
    },
  );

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

describe('Gateway indexing safeguards', () => {
  it('does not turn an authoritative 404 into other data', async () => {
    const { service, http } = setup();
    http.get.mockReturnValue(
      throwError(() => ({ response: { status: 404, data: 'missing' } })),
    );
    await expect(service.getDRepInfo('missing')).rejects.toMatchObject({
      status: 404,
    });
    expect(http.get).toHaveBeenCalledTimes(1);
  });

  it('defers throttling instead of immediately retrying the gateway', async () => {
    const { service, http } = setup();
    http.get.mockReturnValue(throwError(() => ({ response: { status: 429 } })));
    await expect(service.getLatestEpoch()).rejects.toMatchObject({
      reason: 'throttle',
      status: 429,
    });
    expect(http.get).toHaveBeenCalledTimes(1);
  });
});

describe('Cluster IPFS gateway', () => {
  const ipfs = { IPFS_GATEWAY_URL: 'https://ipfs.cluster.test/' };

  it('fetches content from the cluster gateway without credentials or provider budget', async () => {
    const { service, http, budget } = setup(ipfs);
    const payload = Buffer.from('metadata');
    http.get.mockReturnValue(of({ data: payload }));
    await expect(service.getIpfsContent('cid/metadata.json')).resolves.toBe(
      payload,
    );
    expect(http.get).toHaveBeenCalledTimes(1);
    expect(http.get).toHaveBeenCalledWith(
      'https://ipfs.cluster.test/ipfs/cid/metadata.json',
      {
        timeout: 30000,
        maxRedirects: 0,
        maxContentLength: 2 * 1024 * 1024,
        responseType: 'arraybuffer',
        upstream: 'ipfs',
      },
    );
    expect(budget.acquire).not.toHaveBeenCalled();
  });

  it.each([401, 403, 429, 504])(
    'reports a gateway %s as an ordinary failure instead of deferring the provider',
    async (status) => {
      const { service, http, budget } = setup(ipfs);
      http.get.mockReturnValue(throwError(() => ({ response: { status } })));
      const failure = await service.getIpfsContent('cid').catch((e) => e);
      expect(failure).toBeInstanceOf(HttpException);
      expect(failure).not.toBeInstanceOf(ProviderDeferred);
      expect(failure.getStatus()).toBe(status);
      expect(budget.failure).not.toHaveBeenCalled();
    },
  );

  it('fails without a request when no gateway is configured', async () => {
    const { service, http } = setup();
    await expect(service.getIpfsContent('cid')).rejects.toBeInstanceOf(
      HttpException,
    );
    expect(http.get).not.toHaveBeenCalled();
  });

  it.each(['', '/cid', '../api/v0/id', 'cid/../x', 'cid?format=car', 'cid#x'])(
    'refuses the unsafe content path "%s"',
    async (path) => {
      const { service, http } = setup(ipfs);
      await expect(service.getIpfsContent(path)).rejects.toBeInstanceOf(
        HttpException,
      );
      expect(http.get).not.toHaveBeenCalled();
    },
  );

  it.each(['ipfs.cluster.test', 'ftp://ipfs.cluster.test'])(
    'rejects the gateway address "%s" at startup',
    (address) => {
      expect(() => setup({ IPFS_GATEWAY_URL: address })).toThrow(
        'IPFS_GATEWAY_URL must be an http or https URL',
      );
    },
  );
});

describe('claim lookups stay on their own gateway route', () => {
  it.each([
    [
      'getStakeAddressInfo',
      '/accounts/stake%2F..%2Fgovernance%2Fdreps%2Fdrep1',
    ],
    ['getDRepInfo', '/governance/dreps/drep1%2F..%2F..%2Faccounts%2Fstake'],
  ] as const)(
    '%s encodes its path segment, so a crafted ID cannot reach another route',
    async (method, endpoint) => {
      const { service, http } = setup();
      http.get.mockReturnValue(
        of({
          data:
            method === 'getDRepInfo'
              ? wire({ amount: '1' })
              : { controlled_amount: '1' },
        }),
      );
      const id =
        method === 'getDRepInfo'
          ? 'drep1/../../accounts/stake'
          : 'stake/../governance/dreps/drep1';
      await service[method](id);
      expect(http.get).toHaveBeenCalledWith(
        `${gateway}${endpoint}`,
        expect.anything(),
      );
    },
  );
});

describe('metadata label reads', () => {
  it('asks for an uncompressed list, which the gateway can check', async () => {
    const { service, http } = setup();
    http.get.mockReturnValue(of({ data: wire([]) }));
    await service.getTransactionsByMetadataLabel('1694');
    expect(http.get).toHaveBeenCalledExactlyOnceWith(
      `${gateway}/metadata/txs/labels/1694?page=1&count=100&order=desc`,
      expect.objectContaining({
        headers: expect.objectContaining({ 'Accept-Encoding': 'identity' }),
      }),
    );
  });
});
