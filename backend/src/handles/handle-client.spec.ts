import { Address } from '@emurgo/cardano-serialization-lib-nodejs';
import { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HandleClient } from './handle-client';
import { HandleRequestQueue } from './handle-request-queue';

const holder = {
  name: 'some-name',
  holder: 'stake1upublic',
  handle_type: 'handle',
};

const SELF_HOSTED =
  'http://koios-gateway-mainnet-handles-api.koios-gateway.svc.cluster.local:3141';

function setup(network = 'mainnet', enabled = 'true', apiUrl?: string) {
  const fetch = vi.fn<typeof globalThis.fetch>();
  vi.stubGlobal('fetch', fetch);
  const acquire = vi
    .fn<HandleRequestQueue['acquire']>()
    .mockResolvedValue(true);
  const backoff = vi
    .fn<HandleRequestQueue['backoff']>()
    .mockResolvedValue(undefined);
  const client = new HandleClient(
    new ConfigService({
      CARDANO_NETWORK: network,
      ADA_HANDLE_ENABLED: enabled,
      ADA_HANDLE_API_URL: apiUrl,
    }),
    { acquire, backoff } as unknown as HandleRequestQueue,
  );
  return { client, fetch, acquire, backoff };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('Handle client', () => {
  it.each([
    ['mainnet', 'https://api.handle.me'],
    ['preview', 'https://preview.api.handle.me'],
  ])(
    'uses the fixed %s origin without forwarding viewer headers',
    async (network, origin) => {
      const { client, fetch } = setup(network);
      fetch.mockResolvedValue(Response.json(holder));
      await expect(client.getHandle('$Some-Name')).resolves.toEqual({
        kind: 'found',
        value: holder,
      });
      const signal = fetch.mock.calls[0][1]?.signal;
      expect(signal).toBeInstanceOf(AbortSignal);
      expect(fetch).toHaveBeenCalledWith(`${origin}/handles/some-name`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        credentials: 'omit',
        redirect: 'error',
        signal,
      });
    },
  );

  it('rejects invalid identifiers and disables outbound calls and queue use when switched off', async () => {
    const { client, fetch, acquire } = setup('mainnet', 'false');
    await expect(client.getHandle('some-name')).resolves.toEqual({
      kind: 'unavailable',
      reason: 'disabled',
    });
    await expect(client.getHandle('../secrets')).resolves.toEqual({
      kind: 'unavailable',
      reason: 'invalid_identifier',
    });
    await expect(client.getHolder('stake1not-a-real-address')).resolves.toEqual(
      { kind: 'unavailable', reason: 'invalid_identifier' },
    );
    expect(acquire).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('sends public addresses only to their own network', async () => {
    const mainnet = Address.from_hex(`e1${'a3'.repeat(28)}`).to_bech32();
    const preview = Address.from_hex(`e0${'a3'.repeat(28)}`).to_bech32();
    const { client, fetch } = setup('preview');
    const answer = { address: preview, default_handle: 'alice' };
    fetch.mockResolvedValue(Response.json(answer));
    await expect(client.getHolder(mainnet)).resolves.toEqual({
      kind: 'unavailable',
      reason: 'invalid_identifier',
    });
    await expect(client.getHolder(preview)).resolves.toEqual({
      kind: 'found',
      value: answer,
    });
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch.mock.calls[0][0]).toBe(
      `https://preview.api.handle.me/holders/${preview}`,
    );
  });

  it('sends every read to the self-hosted origin when configured', async () => {
    const { client, fetch, acquire } = setup('mainnet', 'true', SELF_HOSTED);
    fetch
      .mockResolvedValueOnce(Response.json(holder))
      .mockResolvedValueOnce(
        Response.json([
          { ...holder, name: 'some-name@drep', drep: { cip_129: 'drep1test' } },
        ]),
      );
    await expect(client.getHandle('some-name')).resolves.toMatchObject({
      kind: 'found',
    });
    await expect(client.getDrepSubhandles()).resolves.toMatchObject({
      kind: 'found',
    });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      `${SELF_HOSTED}/handles/some-name`,
      `${SELF_HOSTED}/handles/drep/subhandles`,
    ]);
    expect(acquire).toHaveBeenCalledTimes(2);
  });

  it('uses the same queue and fixed origin for the documented DRep feed', async () => {
    const { client, fetch, acquire } = setup('preview');
    fetch.mockResolvedValue(
      Response.json([
        { ...holder, name: 'some-name@drep', drep: { cip_129: 'drep1test' } },
      ]),
    );
    await expect(client.getDrepSubhandles()).resolves.toMatchObject({
      kind: 'found',
      value: [{ name: 'some-name@drep', drep: { cip_129: 'drep1test' } }],
    });
    expect(fetch.mock.calls[0][0]).toBe(
      'https://preview.api.handle.me/handles/drep/subhandles',
    );
    expect(acquire).toHaveBeenCalledOnce();
  });

  it('consumes linked DRep pages using the shared queue', async () => {
    const { client, fetch, acquire } = setup();
    const first = { ...holder, name: 'first@drep' };
    const second = { ...holder, name: 'second@drep' };
    fetch
      .mockResolvedValueOnce(
        Response.json([first], {
          headers: {
            Link: '</>; rel="service-doc", <?cursor=two>; rel="next"',
          },
        }),
      )
      .mockResolvedValueOnce(Response.json([second]));
    await expect(client.getDrepSubhandles()).resolves.toEqual({
      kind: 'found',
      value: [first, second],
    });
    expect(fetch.mock.calls[1][0]).toBe(
      'https://api.handle.me/handles/drep/subhandles?cursor=two',
    );
    expect(acquire).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['missing', '<?cursor=two>; rel=next', 2],
    ['mixed case', '<?cursor=two>; rel="prev Next"', 2],
    ['unterminated', '<?cursor=two>; rel="next', 1],
    ['duplicate', '<?cursor=two>; rel=prev; rel=next', 1],
    [
      'external',
      '<https://other.invalid/handles/drep/subhandles>; rel=next',
      1,
    ],
    ['cycle', '</handles/drep/subhandles>; rel=next', 1],
  ] as const)(
    'rejects a %s continuation without returning a partial feed',
    async (_, link, calls) => {
      const { client, fetch } = setup();
      fetch
        .mockResolvedValueOnce(
          Response.json([{ ...holder, name: 'first@drep' }], {
            headers: { Link: link },
          }),
        )
        .mockResolvedValueOnce(new Response(null, { status: 404 }));
      await expect(client.getDrepSubhandles()).resolves.toMatchObject({
        kind: 'unavailable',
      });
      expect(fetch).toHaveBeenCalledTimes(calls);
    },
  );

  it('distinguishes malformed payloads, authoritative misses, and upstream errors', async () => {
    const { client, fetch } = setup();
    fetch.mockResolvedValueOnce(Response.json({}));
    fetch.mockResolvedValueOnce(new Response('not json'));
    fetch.mockResolvedValueOnce(new Response(null, { status: 404 }));
    fetch.mockResolvedValueOnce(new Response(null, { status: 503 }));
    for (const reason of ['malformed', 'malformed']) {
      await expect(client.getHandle('x')).resolves.toEqual({
        kind: 'unavailable',
        reason,
      });
    }
    await expect(client.getHandle('x')).resolves.toEqual({ kind: 'not_found' });
    await expect(client.getHandle('x')).resolves.toEqual({
      kind: 'unavailable',
      reason: 'upstream',
    });
    expect(client.snapshotMetrics()).toEqual({
      malformed: 2,
      not_found: 1,
      upstream: 1,
    });
  });

  it.each([
    [202, 'catching_up', null, 5_000],
    [429, 'rate_limited', '3', 3_000],
    [429, 'rate_limited', 'Fri, 18 Dec 2026 15:30:07 GMT', 7_000],
    [429, 'rate_limited', 'bad', 5_000],
  ] as const)(
    'shares cooldown on %d without treating the answer as a miss',
    async (status, reason, retryAfter, wait) => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-18T15:30:00Z'));
      const { client, fetch, backoff } = setup();
      fetch.mockResolvedValue(
        new Response(null, {
          status,
          headers:
            typeof retryAfter === 'string'
              ? { 'Retry-After': retryAfter }
              : undefined,
        }),
      );
      await expect(client.getHandle('x')).resolves.toEqual({
        kind: 'unavailable',
        reason,
      });
      expect(backoff).toHaveBeenCalledOnce();
      expect(backoff).toHaveBeenCalledWith(wait);
      expect(fetch).toHaveBeenCalledOnce();
    },
  );

  it('aborts a slow body and does not report a miss', async () => {
    vi.useFakeTimers();
    const { client, fetch } = setup();
    fetch.mockImplementation((_url, init) =>
      Promise.resolve(
        new Response(
          new ReadableStream({
            start(controller) {
              init?.signal?.addEventListener('abort', () =>
                controller.error(new Error('aborted')),
              );
            },
          }),
        ),
      ),
    );
    const answer = client.getHandle('x');
    await vi.advanceTimersByTimeAsync(750);
    await expect(answer).resolves.toEqual({
      kind: 'unavailable',
      reason: 'timeout',
    });
  });

  it('fails closed on queue unavailability', async () => {
    const { client, fetch, acquire } = setup();
    acquire
      .mockRejectedValueOnce(new Error('Redis offline'))
      .mockResolvedValueOnce(false);
    await expect(client.getHandle('x')).resolves.toEqual({
      kind: 'unavailable',
      reason: 'queue_unavailable',
    });
    await expect(client.getHandle('x')).resolves.toEqual({
      kind: 'unavailable',
      reason: 'busy',
    });
    expect(fetch).not.toHaveBeenCalled();
  });
});
