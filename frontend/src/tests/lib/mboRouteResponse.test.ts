import { afterEach, expect, test, vi } from 'vitest';
import { mboRouteResponse } from '@/lib/mboRouteResponse';
import fixture from '../../../cypress/fixtures/mbo-groups.json';
import { mboGroupsSchema } from '@/lib/mboGroups';
const groups = mboGroupsSchema.parse(fixture);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
const at = (path: string) =>
  new URL(`https://untrusted.invalid${path}?cycle=unknown`);
test('found groups render, unknown slugs are true 404s through the site not-found shell', async () => {
  vi.stubEnv('PORT', '19461');
  const fetcher = vi.fn(
    async () => new Response('<main>Site not-found</main>'),
  );
  vi.stubGlobal('fetch', fetcher);
  const lookup = vi.fn(async () => groups);
  expect(
    await mboRouteResponse(at('/en/cardano-mbos-groups/pragma'), { lookup }),
  ).toBeNull();
  const missing = await mboRouteResponse(
    at('/de/cardano-mbos-groups/not-a-group'),
    { lookup },
  );
  expect(missing?.status).toBe(404);
  expect(await missing?.text()).toContain('Site not-found');
  const [target, init] = fetcher.mock.calls[0] as unknown as [URL, RequestInit];
  expect(target.origin).toBe('http://127.0.0.1:19461');
  expect(target.pathname).toBe('/de/mbo-route-status');
  expect(target.searchParams.has('group')).toBe(false);
  expect(target.search).not.toContain('cycle');
  expect(init.credentials).toBe('omit');
  expect(init.headers).toEqual({ Accept: 'text/html' });
});
test('HEAD has no body, bare unknown is 404, and failed inventory is 503 rather than not-found', async () => {
  const missing = await mboRouteResponse(at('/cardano-mbos-groups/missing'), {
    lookup: async () => groups,
    head: true,
  });
  expect(missing?.status).toBe(404);
  expect(await missing?.text()).toBe('');
  const failed = await mboRouteResponse(at('/en/cardano-mbos-groups/pragma'), {
    lookup: async () => undefined,
    head: true,
  });
  expect(failed?.status).toBe(503);
  expect(failed?.headers.get('Retry-After')).toBe('30');
});
test('directory, unrelated paths, assets and RSC never perform group lookups', async () => {
  const lookup = vi.fn();
  for (const path of [
    '/en/cardano-mbos-groups',
    '/en/dreps',
    '/en/cardano-mbos-groups/pragma.png',
  ])
    expect(await mboRouteResponse(at(path), { lookup })).toBeNull();
  expect(
    await mboRouteResponse(at('/en/cardano-mbos-groups/pragma'), {
      lookup,
      document: false,
    }),
  ).toBeNull();
  expect(lookup).not.toHaveBeenCalled();
});

test('document recovery still offers the directory and retry when the shell cannot render', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(null, { status: 500 })),
  );
  const missing = await mboRouteResponse(
    at('/en/cardano-mbos-groups/missing'),
    {
      lookup: async () => groups,
    },
  );
  expect(missing?.status).toBe(404);
  expect(await missing?.text()).toContain('href="/en/cardano-mbos-groups"');
  const failed = await mboRouteResponse(at('/en/cardano-mbos-groups/pragma'), {
    lookup: async () => undefined,
  });
  expect(failed?.status).toBe(503);
  expect(await failed?.text()).toContain('<a href="">Retry</a>');
});

test('a failed inventory hands the validated group slug to the status page', async () => {
  vi.stubEnv('PORT', '19461');
  const fetcher = vi.fn(async () => new Response('<main>Failed</main>'));
  vi.stubGlobal('fetch', fetcher);
  const failed = await mboRouteResponse(at('/en/cardano-mbos-groups/pragma'), {
    lookup: async () => undefined,
  });
  expect(failed?.status).toBe(503);
  const [target] = fetcher.mock.calls[0] as unknown as [URL];
  expect(target.searchParams.get('group')).toBe('pragma');
  expect(target.searchParams.get('status')).toBe('503');
});
