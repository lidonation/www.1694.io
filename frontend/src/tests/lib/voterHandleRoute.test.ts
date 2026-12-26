/** @vitest-environment node */
import { bech32 } from 'bech32';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { NextRequest } from 'next/server';
import proxy from '@/proxy';
import {
  resolveVoterHandle,
  voterHandleName,
  voterHandleRouteResponse,
} from '@/lib/voterHandleRoute';

const stake = (fill: number, header = 0xe1) =>
  bech32.encode(
    'stake',
    bech32.toWords(Uint8Array.from([header, ...Array(28).fill(fill)])),
    128,
  );
const holderA = stake(1);
const holderB = stake(2);
// With a token, as in CI, the proxy also reads the live settings through the stubbed fetch.
beforeEach(() => vi.stubEnv('WEBMCP_ORIGIN_TRIAL_TOKEN', ''));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test.each([
  ['$hopper', 'hopper'],
  ['%24hopper', 'hopper'],
  ['%24HoPPer', 'hopper'],
  ['%24ada%40drep', 'ada@drep'],
  ['$', ''],
  ['%24..', ''],
  ['%24bad%2Fname', ''],
  [holderA, null],
  ['hopper', null],
  ['%E0%A4%A', null],
])('voterHandleName(%s) is %s', (segment, name) => {
  expect(voterHandleName(segment)).toBe(name);
});

test.each(['en', 'de', 'ja'])(
  'a found handle 302s to the stake route in %s, keeping tab and query',
  async (locale) => {
    const resolve = vi
      .fn()
      .mockResolvedValue({ kind: 'found', stakeAddress: holderA });
    const response = await voterHandleRouteResponse(
      new URL(`https://1694.io/${locale}/voters/%24Hopper/impact?range=all`),
      { resolve },
    );
    expect(resolve).toHaveBeenCalledWith('hopper');
    expect(response?.status).toBe(302);
    expect(response?.headers.get('Cache-Control')).toBe('private, no-store');
    expect(response?.headers.get('Location')).toBe(
      `https://1694.io/${locale}/voters/${holderA}/impact?range=all&handle=hopper`,
    );
  },
);

test('a handle that changes hands follows the current holder on each request', async () => {
  const resolve = vi
    .fn()
    .mockResolvedValueOnce({ kind: 'found', stakeAddress: holderA })
    .mockResolvedValueOnce({ kind: 'found', stakeAddress: holderB });
  const url = new URL('https://1694.io/en/voters/$hopper');
  const first = await voterHandleRouteResponse(url, { resolve });
  const second = await voterHandleRouteResponse(url, { resolve });
  expect(first?.headers.get('Location')).toContain(holderA);
  expect(second?.headers.get('Location')).toContain(holderB);
  expect(resolve).toHaveBeenCalledTimes(2);
});

test.each([holderA, 'not-a-handle', ''])(
  'ordinary voter route %j skips resolution',
  async (segment) => {
    const resolve = vi.fn();
    expect(
      await voterHandleRouteResponse(
        new URL(`https://1694.io/en/voters/${segment}`),
        { resolve },
      ),
    ).toBeNull();
    expect(resolve).not.toHaveBeenCalled();
  },
);

test.each([
  ['missing', 404],
  ['unavailable', 503],
] as const)('%s answers %i without a redirect', async (kind, status) => {
  const response = await voterHandleRouteResponse(
    new URL('https://1694.io/en/voters/$nobody'),
    { head: true, resolve: vi.fn().mockResolvedValue({ kind }) },
  );
  expect(response?.status).toBe(status);
  expect(response?.headers.get('Location')).toBeNull();
  expect(response?.headers.get('Cache-Control')).toBe('private, no-store');
  expect(response?.headers.get('Retry-After')).toBe(
    status === 503 ? '30' : null,
  );
});

test('an invalid name is a 404 without a lookup', async () => {
  const resolve = vi.fn();
  const response = await voterHandleRouteResponse(
    new URL('https://1694.io/en/voters/%24no%20spaces'),
    { head: true, resolve },
  );
  expect(response?.status).toBe(404);
  expect(resolve).not.toHaveBeenCalled();
});

test('the 404 falls back to a minimal escaped page when loopback fails', async () => {
  vi.stubEnv('PORT', 'bad');
  const response = await voterHandleRouteResponse(
    new URL('https://1694.io/en/voters/$nobody'),
    { resolve: vi.fn().mockResolvedValue({ kind: 'missing' }) },
  );
  const html = await response!.text();
  expect(response?.status).toBe(404);
  expect(html).toContain('No address holds this handle');
  expect(html).toContain('href="/en/dreps/list"');
});

test('the 404 renders the shared shell over loopback with its status', async () => {
  vi.stubEnv('PORT', '18009');
  const fetch = vi.fn().mockResolvedValue(new Response('<main>shell</main>'));
  vi.stubGlobal('fetch', fetch);
  const response = await voterHandleRouteResponse(
    new URL('https://1694.io/sw/voters/$nobody'),
    { resolve: vi.fn().mockResolvedValue({ kind: 'missing' }) },
  );
  expect(response?.status).toBe(404);
  expect(await response?.text()).toContain('shell');
  expect(String(fetch.mock.calls[0][0])).toBe(
    'http://127.0.0.1:18009/sw/voter-handle-status?handle=nobody&status=404',
  );
});

test.each([
  [
    Response.json({ holder: holderA }),
    { kind: 'found', stakeAddress: holderA },
  ],
  [new Response('', { status: 404 }), { kind: 'missing' }],
  [new Response('', { status: 503 }), { kind: 'unavailable' }],
  [new Response('', { status: 429 }), { kind: 'unavailable' }],
  [Response.json({}), { kind: 'unavailable' }],
  // Enterprise or payment holders never get a stake address guessed.
  [
    Response.json({
      holder: bech32.encode(
        'addr',
        bech32.toWords(Uint8Array.from([0x61, ...Array(28).fill(3)])),
        128,
      ),
    }),
    { kind: 'missing' },
  ],
])('backend answer %#', async (answer, expected) => {
  vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'http://backend.test/');
  const fetch = vi.fn().mockResolvedValue(answer);
  vi.stubGlobal('fetch', fetch);
  expect(await resolveVoterHandle('ada@drep')).toEqual(expected);
  expect(fetch.mock.calls[0][0]).toBe(
    'http://backend.test/handles/resolve/ada%40drep',
  );
});

test('an outage or missing configuration is never a 404', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')));
  vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'http://backend.test');
  expect(await resolveVoterHandle('hopper')).toEqual({ kind: 'unavailable' });
  vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', '');
  expect(await resolveVoterHandle('hopper')).toEqual({ kind: 'unavailable' });
});

test('the proxy redirects /voters/$name and leaves stake routes alone', async () => {
  vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'http://backend.test');
  const fetch = vi.fn().mockResolvedValue(Response.json({ holder: holderA }));
  vi.stubGlobal('fetch', fetch);
  const response = await proxy(
    new NextRequest('https://1694.io/de/voters/%24hopper'),
  );
  expect(response.status).toBe(302);
  expect(response.headers.get('Location')).toBe(
    `https://1694.io/de/voters/${holderA}?handle=hopper`,
  );
  fetch.mockClear();
  const plain = await proxy(
    new NextRequest(`https://1694.io/de/voters/${holderA}`),
  );
  expect(plain.status).toBe(200);
  expect(fetch).not.toHaveBeenCalled();
});

test('with ADA Handles switched off, /voters/$name is an ordinary route with no lookup', async () => {
  vi.stubEnv('NEXT_PUBLIC_ADA_HANDLE_ENABLED', 'false');
  vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'http://backend.test');
  const resolve = vi.fn();
  expect(
    await voterHandleRouteResponse(
      new URL('https://1694.io/en/voters/$hopper'),
      { resolve },
    ),
  ).toBeNull();
  expect(resolve).not.toHaveBeenCalled();
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const response = await proxy(
    new NextRequest('https://1694.io/de/voters/%24hopper'),
  );
  expect(response.headers.get('Location')).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});
