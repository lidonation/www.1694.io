import { NextRequest } from 'next/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { GET } from '@/app/api/agent-tools/route';
import { resetRuntimeConfigCache } from '@/lib/runtimeConfig.server';
import proxy from '@/proxy';

const entityRoute = vi.hoisted(() => vi.fn());
vi.mock('@/lib/entityRouteResponse', () => ({
  entityRouteResponse: entityRoute,
}));

const token = 'A3fixture+token/with=chars==';
let overrides: Record<string, boolean>;

beforeEach(() => {
  overrides = {};
  resetRuntimeConfigCache();
  vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'https://api.example');
  vi.stubEnv('AGENT_TOOLS_ENABLED', 'true');
  vi.stubEnv('WEBMCP_ORIGIN_TRIAL_TOKEN', token);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL) =>
      String(input) === 'https://api.example/runtime-config'
        ? Response.json({ schema: 1, revision: 1, status: 'fresh', overrides })
        : new Response(null, { status: 404 }),
    ),
  );
});

afterEach(() => {
  resetRuntimeConfigCache();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const page = (path: string) => proxy(new NextRequest(`https://1694.io${path}`));
const sentToken = async (path = '/en') =>
  (await page(path)).headers.get('origin-trial');
const setting = async () => (await GET()).json();

test.each([
  ['a page', '/en', 200],
  ['a page in another language', '/de/dreps/list', 200],
  ['an unknown page', '/en/no-such-page', 200],
  ['an error page', '/no-such-page', 404],
])('sends the trial token with %s', async (_label, path, status) => {
  const response = await page(path);
  expect(response.status).toBe(status);
  expect(response.headers.get('origin-trial')).toBe(token);
});

test('sends no token with a file', async () => {
  expect(await sentToken('/svgs/logo.svg')).toBeNull();
});

test('an in-app navigation sends no token and never waits for the setting', async () => {
  const response = await proxy(
    new NextRequest('https://1694.io/en', { headers: { rsc: '1' } }),
  );
  expect(response.status).toBe(200);
  expect(response.headers.has('origin-trial')).toBe(false);
  expect(fetch).not.toHaveBeenCalled();
});

test('a page the browser loads ahead of a visit still carries the token', async () => {
  const response = await proxy(
    new NextRequest('https://1694.io/en', {
      headers: { 'sec-purpose': 'prefetch;prerender' },
    }),
  );
  expect(response.headers.get('origin-trial')).toBe(token);
});

test('leaves a redirect alone, whose headers cannot change', async () => {
  const destination = 'https://1694.io/en/cardano-treasury-funded-entities/new';
  entityRoute.mockResolvedValueOnce(Response.redirect(destination, 308));
  const response = await page('/en/cardano-treasury-funded-entities/old');
  expect(response.status).toBe(308);
  expect(response.headers.get('location')).toBe(destination);
});

test('is off without a deployment value or a published one', async () => {
  vi.stubEnv('AGENT_TOOLS_ENABLED', undefined);
  expect(await sentToken()).toBeNull();
  expect(await setting()).toEqual({ enabled: false });
});

test('a published value turns it off, and on again, without a deploy', async () => {
  expect(await setting()).toEqual({ enabled: true });
  overrides = { 'agent-tools': false };
  resetRuntimeConfigCache();
  expect(await sentToken()).toBeNull();
  expect(await setting()).toEqual({ enabled: false });
  overrides = { 'agent-tools': true };
  resetRuntimeConfigCache();
  expect(await sentToken()).toBe(token);
  expect(await setting()).toEqual({ enabled: true });
});

test('the setting is never served from a cache', async () => {
  expect((await GET()).headers.get('cache-control')).toBe('no-store');
});

test.each([
  ['missing', undefined],
  ['empty', ''],
  ['blank', ' '],
  ['not a header value', 'abc\ndef'],
])('a page with a token that is %s sends no header', async (_label, value) => {
  vi.stubEnv('WEBMCP_ORIGIN_TRIAL_TOKEN', value);
  const response = await page('/en');
  expect(response.status).toBe(200);
  expect(response.headers.has('origin-trial')).toBe(false);
});
