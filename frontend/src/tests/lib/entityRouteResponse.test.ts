import { resetRuntimeConfigCache } from '@/lib/runtimeConfig.server';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { entityRouteResponse } from '@/lib/entityRouteResponse';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test('renders the site 404 through fixed loopback without forwarding identity or trusting origin', async () => {
  vi.stubEnv('PORT', '19461');
  const fetcher = vi.fn(
    async () => new Response('<main>Shared not-found page</main>'),
  );
  vi.stubGlobal('fetch', fetcher);
  const response = await entityRouteResponse(
    new URL(
      'https://untrusted.invalid/de/cardano-treasury-funded-entities/kijani-labs/claim?private=secret',
    ),
  );
  expect(response?.status).toBe(404);
  expect(response?.headers.get('X-Robots-Tag')).toBe('noindex, follow');
  expect(response?.headers.get('Cache-Control')).toBe('private, no-store');
  expect(await response?.text()).toContain('Shared not-found page');
  const [target, init] = fetcher.mock.calls[0] as unknown as [URL, RequestInit];
  expect(target.origin).toBe('http://127.0.0.1:19461');
  expect(target.pathname).toBe('/de/entity-route-status');
  expect(target.searchParams.get('path')).toBe(
    '/de/cardano-treasury-funded-entities/kijani-labs/claim',
  );
  expect(target.search).not.toContain('secret');
  expect(init.credentials).toBe('omit');
  expect(init.headers).toEqual({ Accept: 'text/html' });
});
test('HEAD and client navigation never render loopback', async () => {
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  const url = new URL(
    'https://site.test/en/cardano-treasury-funded-entities/example/claim',
  );
  expect((await entityRouteResponse(url, { head: true }))?.status).toBe(404);
  expect(await entityRouteResponse(url, { document: false })).toBeNull();
  expect(fetcher).not.toHaveBeenCalled();
});
test('a failed shell render keeps a localized noindex 404 fallback', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new Error('offline');
    }),
  );
  const response = await entityRouteResponse(
    new URL(
      'https://site.test/en/cardano-treasury-funded-entities/missing/claim',
    ),
  );
  expect(response?.status).toBe(404);
  const html = await response?.text();
  expect(html).toContain('noindex');
  expect(html).toContain('Page not found');
});

describe('the profile route answers from its lookup', () => {
  const at = (path: string) => new URL(`https://site.test${path}?ref=list`);
  test('a found profile renders; client navigation is never looked up', async () => {
    const lookup = vi.fn(async () => ({
      status: 'found' as const,
      value: {} as never,
    }));
    expect(
      await entityRouteResponse(
        at('/en/cardano-treasury-funded-entities/kijani-labs'),
        { lookup },
      ),
    ).toBeNull();
    expect(
      await entityRouteResponse(
        at('/en/cardano-treasury-funded-entities/kijani-labs'),
        {
          lookup,
          document: false,
        },
      ),
    ).toBeNull();
    expect(lookup).toHaveBeenCalledOnce();
    expect(lookup).toHaveBeenCalledWith('kijani-labs');
  });
  test('a retired alias moves permanently, keeping locale and query', async () => {
    const response = await entityRouteResponse(
      at('/sw/cardano-treasury-funded-entities/old-kijani'),
      { lookup: async () => ({ status: 'moved', slug: 'kijani-labs' }) },
    );
    expect(response?.status).toBe(308);
    expect(response?.headers.get('location')).toBe(
      'https://site.test/sw/cardano-treasury-funded-entities/kijani-labs?ref=list',
    );
  });
  test('unknown is a 404 and a failed read a 503, both rendering the profile state', async () => {
    vi.stubEnv('PORT', '19461');
    const fetcher = vi.fn(async () => new Response('<main>state</main>'));
    vi.stubGlobal('fetch', fetcher);
    const unknown = await entityRouteResponse(
      at('/en/cardano-treasury-funded-entities/nobody'),
      { lookup: async () => ({ status: 'not-found' }) },
    );
    expect(unknown?.status).toBe(404);
    const failed = await entityRouteResponse(
      at('/ja/cardano-treasury-funded-entities/kijani-labs'),
      { lookup: async () => ({ status: 'failed' }) },
    );
    expect(failed?.status).toBe(503);
    expect(failed?.headers.get('Retry-After')).toBe('30');
    expect(failed?.headers.get('X-Robots-Tag')).toBe('noindex, follow');
    const targets = fetcher.mock.calls.map(
      (call) => (call as unknown as [URL])[0],
    );
    expect(
      targets.map((t) => [
        t.pathname,
        t.searchParams.get('entity'),
        t.searchParams.get('status'),
      ]),
    ).toEqual([
      ['/en/entity-route-status', 'nobody', '404'],
      ['/ja/entity-route-status', 'kijani-labs', '503'],
    ]);
    const head = await entityRouteResponse(
      at('/en/cardano-treasury-funded-entities/nobody'),
      { head: true, lookup: async () => ({ status: 'not-found' }) },
    );
    expect(head?.status).toBe(404);
  });
  test('a bare profile path is left to the locale redirect, and odd slugs keep the 404', async () => {
    const lookup = vi.fn();
    expect(
      await entityRouteResponse(
        at('/cardano-treasury-funded-entities/kijani-labs'),
        { lookup },
      ),
    ).toBeNull();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('x')),
    );
    expect(
      (
        await entityRouteResponse(
          at('/en/cardano-treasury-funded-entities/Kijani_Labs'),
          { lookup },
        )
      )?.status,
    ).toBe(404);
    expect(lookup).not.toHaveBeenCalled();
  });
});

test('published directory passes through for GET and HEAD', async () => {
  const url = new URL(
    'https://site.test/en/cardano-treasury-funded-entities?q=ada',
  );
  expect(await entityRouteResponse(url)).toBeNull();
  expect(await entityRouteResponse(url, { head: true })).toBeNull();
});

test('record is public, uses the profile lookup and keeps its tab on alias redirects', async () => {
  const url = new URL(
    'https://site.test/de/cardano-treasury-funded-entities/old/record?page=2',
  );
  const found = async () => ({ status: 'found' as const, value: {} as never });
  expect(await entityRouteResponse(url, { lookup: found })).toBeNull();
  expect(
    await entityRouteResponse(url, { head: true, lookup: found }),
  ).toBeNull();
  const moved = await entityRouteResponse(url, {
    lookup: async () => ({ status: 'moved', slug: 'kijani-labs' }),
  });
  expect(moved?.headers.get('location')).toBe(
    'https://site.test/de/cardano-treasury-funded-entities/kijani-labs/record?page=2',
  );
  expect(
    (
      await entityRouteResponse(url, {
        head: true,
        lookup: async () => ({ status: 'not-found' }),
      })
    )?.status,
  ).toBe(404);
});

test.each(['edit', 'wallets'])(
  '%s owner URL uses the public lookup and preserves its alias tab',
  async (tab) => {
    const url = new URL(
      `https://site.test/en/cardano-treasury-funded-entities/kijani-labs/${tab}`,
    );
    expect(
      await entityRouteResponse(url, {
        lookup: async () => ({ status: 'found', value: {} as never }),
      }),
    ).toBeNull();
    const moved = await entityRouteResponse(url, {
      lookup: async () => ({ status: 'moved', slug: 'kijani' }),
    });
    expect(moved?.headers.get('location')).toBe(
      `https://site.test/en/cardano-treasury-funded-entities/kijani/${tab}`,
    );
  },
);

test('dispute route is public for a found entity, preserves subject on aliases and guards absent/failed entities', async () => {
  const url = new URL(
    'https://site.test/de/cardano-treasury-funded-entities/old/dispute?subject=other',
  );
  const found = async () => ({ status: 'found' as const, value: {} as never });
  expect(await entityRouteResponse(url, { lookup: found })).toBeNull();
  expect(
    await entityRouteResponse(url, { head: true, lookup: found }),
  ).toBeNull();
  const moved = await entityRouteResponse(url, {
    lookup: async () => ({ status: 'moved', slug: 'kijani-labs' }),
  });
  expect(moved?.headers.get('location')).toBe(
    'https://site.test/de/cardano-treasury-funded-entities/kijani-labs/dispute?subject=other',
  );
  for (const [status, code] of [
    ['not-found', 404],
    ['failed', 503],
  ] as const) {
    const response = await entityRouteResponse(url, {
      head: true,
      lookup: async () => ({ status }),
    });
    expect(response?.status).toBe(code);
    expect(response?.headers.get('x-robots-tag')).toContain('noindex');
  }
});

test.each(['other', 'wrong_wallet', 'unknown', 'other&subject=wrong_detail'])(
  '503 recovery forwards only one validated dispute subject: %s',
  async (subject) => {
    vi.stubEnv('PORT', '19461');
    const fetcher = vi.fn(async () => new Response('<main>state</main>'));
    vi.stubGlobal('fetch', fetcher);
    const response = await entityRouteResponse(
      new URL(
        `https://site.test/en/cardano-treasury-funded-entities/broken/dispute?subject=${subject}&private=secret`,
      ),
      { lookup: async () => ({ status: 'failed' }) },
    );
    expect(response?.status).toBe(503);
    const target = (fetcher.mock.calls[0] as unknown as [URL])[0];
    expect(target.searchParams.get('subject')).toBe(
      subject === 'other' || subject === 'wrong_wallet' ? subject : null,
    );
    expect(target.search).not.toContain('secret');
  },
);

test('direct claim entry follows the revision, without intercepting the confirmation route', async () => {
  vi.useFakeTimers();
  vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'http://api.example.test');
  let revision = 1;
  let enabled = false;
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        schema: 1,
        revision,
        status: 'fresh',
        overrides: { 'entity-claim-entry': enabled },
      }),
    ),
  );
  const base =
    'https://site.test/en/cardano-treasury-funded-entities/kijani-labs';
  const lookup = vi.fn(async () => ({
    status: 'found' as const,
    value: {} as never,
  }));
  const request = () =>
    entityRouteResponse(new URL(`${base}/claim`), { head: true, lookup });
  try {
    expect((await request())?.status).toBe(404);
    expect(lookup).not.toHaveBeenCalled();
    revision++;
    enabled = true;
    vi.advanceTimersByTime(15_001);
    expect(await request()).toBeNull();
    expect(lookup).toHaveBeenCalledOnce();
    revision++;
    enabled = false;
    vi.advanceTimersByTime(15_001);
    expect((await request())?.status).toBe(404);
    expect(
      await entityRouteResponse(
        new URL('https://site.test/en/entity-claims/confirm?token=test'),
        { lookup },
      ),
    ).toBeNull();
  } finally {
    resetRuntimeConfigCache();
    vi.unstubAllEnvs();
    vi.useRealTimers();
  }
});
