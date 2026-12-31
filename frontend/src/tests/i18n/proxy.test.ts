import { NextRequest } from 'next/server';
import { afterEach, expect, test, vi } from 'vitest';
import { bech32 } from 'bech32';
import proxy from '@/proxy';
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test.each([
  '/manifest.webmanifest',
  '/favicon.ico',
  '/icons/1694-192.png',
  '/img/example.avif',
])(
  'serves static asset %s without a language-selection document',
  async (path) => {
    const response = await proxy(new NextRequest(`https://1694.io${path}`));
    expect(response.headers.get('x-middleware-next')).toBe('1');
    expect(response.headers.get('content-type') ?? '').not.toContain(
      'text/html',
    );
  },
);

test('bare page addresses still show the private language chooser', async () => {
  const response = await proxy(new NextRequest('https://1694.io/'));
  expect(response.headers.get('content-type')).toContain('text/html');
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(await response.text()).toContain('href="/en/"');
});

test.each([
  ['/en/dreps/drep_always_abstain/votes', '/en/dreps/drep_always_abstain'],
  ['/de/dreps/drep_always_abstain/notes/', '/de/dreps/drep_always_abstain'],
  [
    '/ja/dreps/drep_always_no_confidence/notes?page=2',
    '/ja/dreps/drep_always_no_confidence',
  ],
])(
  'the Votes or Notes address of an automatic option (%s) redirects to its Profile tab',
  async (path, target) => {
    const response = await proxy(new NextRequest(`https://1694.io${path}`));
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(`https://1694.io${target}`);
  },
);

test.each([
  '/en/dreps/drep_always_abstain',
  '/en/dreps/drep_always_abstain/timeline',
  '/en/dreps/drep_always_abstain/delegators',
])('an automatic option tab %s is not redirected', async (path) => {
  vi.stubGlobal('fetch', vi.fn());
  const response = await proxy(
    new NextRequest(`https://1694.io${path}`, { headers: { rsc: '1' } }),
  );
  expect(response.status).toBe(200);
  expect(response.headers.get('location')).toBeNull();
});

test.each(['/en/dreps/notes', '/en/dreps/list'])(
  '%s is not a profile and needs no lookup',
  async (path) => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const response = await proxy(new NextRequest(`https://1694.io${path}`));
    expect(response.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
  },
);

test('preserves an error status while rendering the shared shell only through loopback', async () => {
  const id = bech32.encode('drep', bech32.toWords(Buffer.alloc(28, 1)), 200);
  vi.stubEnv('PORT', '18007');
  vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'http://backend.test');
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response('', { status: 404 }))
    .mockResolvedValueOnce(
      new Response(
        '<header>Shell</header><main>No DRep</main><footer>Footer</footer>',
      ),
    );
  vi.stubGlobal('fetch', fetch);
  const response = await proxy(
    new NextRequest(`https://untrusted-host.invalid/en/dreps/${id}`, {
      headers: { Cookie: 'private=test' },
    }),
  );
  expect(response.status).toBe(404);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(await response.text()).toContain('<header>Shell</header>');
  const [url, init] = fetch.mock.calls[1];
  expect(String(url)).toMatch(
    /^http:\/\/127\.0\.0\.1:18007\/en\/profile-status/,
  );
  expect(init.headers).toEqual({ Accept: 'text/html' });
});

test.each([
  { rsc: '1' },
  { 'next-router-prefetch': '1' },
  { purpose: 'prefetch' },
  { 'sec-purpose': 'prefetch;prerender' },
])(
  'client navigations and prefetches skip the existence read: %j',
  async (headers) => {
    const id = bech32.encode('drep', bech32.toWords(Buffer.alloc(28, 1)), 200);
    vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'http://backend.test');
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const response = await proxy(
      new NextRequest(`https://1694.io/en/dreps/${id}`, { headers }),
    );
    expect(fetch).not.toHaveBeenCalled();
    expect(response.status).not.toBe(404);
    expect(response.status).not.toBe(503);
  },
);

test.each(['/en', '/de/dreps', '/en/dreps/list?page=3&utm_source=test'])(
  'eligible %s advertises only trusted reciprocal canonical HTTP alternates',
  async (path) => {
    vi.stubEnv('SITE_ORIGIN', 'https://canonical.example');
    const response = await proxy(
      new NextRequest(`https://untrusted.invalid${path}`, {
        headers: {
          'x-forwarded-host': 'poisoned.invalid',
          'x-forwarded-proto': 'http',
        },
      }),
    );
    const link = response.headers.get('link');
    expect(link).toContain('https://canonical.example/en');
    expect(link).toContain('https://canonical.example/de');
    expect(link).not.toContain('untrusted.invalid');
    expect(link).not.toContain('poisoned.invalid');
    expect(link).not.toContain('utm_source');
    if (path.includes('page=3'))
      expect(link).toContain('/de/dreps/list?page=3');
  },
);

test('en and de HTTP alternatives are reciprocal', async () => {
  const headers = await Promise.all(
    ['en', 'de'].map(async (locale) =>
      (
        await proxy(new NextRequest(`https://host.invalid/${locale}/dreps`))
      ).headers.get('link'),
    ),
  );
  expect(headers[0]).toBeTruthy();
  expect(headers[0]).toEqual(headers[1]);
});

test.each([
  '/en/learn/cip-1694',
  '/de/learn/cardano-governance-constitution',
  '/en/analytics',
  '/en/cardano-governance-pulse',
  '/en/not-a-route',
  '/en/dreps/notes',
  '/en/dreps/workflow/profile/new',
  '/en/dreps/drep_always_abstain',
  '/en/dreps/list?s=Alice&page=2',
  '/en/dreps/list?on_chain=inactive',
  '/en/dreps/list?s=ada&sort=votes&order=asc',
])(
  'unverified, placeholder, missing or noindex route %s has no HTTP language inventory',
  async (path) => {
    const response = await proxy(
      new NextRequest(`https://untrusted.invalid${path}`, {
        headers: { rsc: '1' },
      }),
    );
    expect(response.headers.get('link')).toBeNull();
  },
);

test.each([
  ['/', '/en'],
  ['/?utm_source=x', '/en'],
  ['/dreps', '/en/dreps'],
  ['/dreps?page=2', '/en/dreps'],
  ['/dreps/list', '/en/dreps/list'],
  ['/dreps/list?utm_source=x', '/en/dreps/list'],
  ['/learn/cip-1694?search=a%26b&x=1', '/en/learn/cip-1694'],
])(
  'the bare address %s names its English page as canonical, whatever the visitor sends',
  async (path, canonical) => {
    for (const headers of [
      {},
      {
        cookie: 'NEXT_LOCALE=sw; language=ja',
        'accept-language': 'de-DE',
        'user-agent': 'Googlebot',
      },
    ]) {
      const get = await proxy(
        new NextRequest(`https://untrusted.invalid${path}`, { headers }),
      );
      const html = await get.text();
      expect(html).toContain(
        `<link rel="canonical" href="https://www.1694.io${canonical}">`,
      );
      expect(html).not.toContain('noindex');
      const head = await proxy(
        new NextRequest(`https://untrusted.invalid${path}`, {
          method: 'HEAD',
          headers,
        }),
      );
      expect(await head.text()).toBe('');
      for (const response of [get, head]) {
        expect(response.status).toBe(200);
        expect(response.headers.get('x-robots-tag')).toBeNull();
        expect(response.headers.get('cache-control')).toBe('private, no-store');
        expect(response.headers.get('set-cookie')).toBeNull();
        expect(response.headers.get('location')).toBeNull();
      }
    }
  },
);

test.each([
  '/analytics',
  '/voting-center',
  '/dreps/register',
  '/dreps/list?s=ada',
  '/dreps/list/votes',
  '/cardano-governance-proposals?cycle=x',
])('the bare address %s stays out of search results', async (path) => {
  for (const method of ['GET', 'HEAD']) {
    const response = await proxy(
      new NextRequest(`https://1694.io${path}`, { method }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('x-robots-tag')).toBe('noindex, follow');
    const html = await response.text();
    expect(html).not.toContain('rel="canonical"');
    if (method === 'GET')
      expect(html).toContain('<meta name="robots" content="noindex, follow">');
  }
});

test.each(['GET', 'HEAD'])(
  '%s missing bare routes are real non-indexable 404s, not choosers or home redirects',
  async (method) => {
    for (const path of [
      '/release-audit-does-not-exist?x=1',
      '/enough',
      '/fr/dreps',
      '/dreps/list/extra',
      '/dev/components',
    ]) {
      const response = await proxy(
        new NextRequest(`https://1694.io${path}`, { method }),
      );
      expect(response.status).toBe(404);
      expect(response.headers.get('x-robots-tag')).toContain('noindex');
      expect(response.headers.get('location')).toBeNull();
      expect(response.headers.get('set-cookie')).toBeNull();
      const html = await response.text();
      expect(html).not.toContain('<script>');
      if (method === 'HEAD') expect(html).toBe('');
      else expect(html).toContain('Page not found');
    }
  },
);

test('bare malformed profiles reuse the existing 404 guard instead of a successful chooser', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const response = await proxy(
    new NextRequest('https://1694.io/dreps/invalid-id'),
  );
  expect(response.status).toBe(404);
  expect(response.headers.get('x-robots-tag')).toContain('noindex');
  expect(fetch).not.toHaveBeenCalled();
});

test.each([404])(
  'bare credential profile retains upstream %s before choosing language',
  async (status) => {
    const id = bech32.encode('drep', bech32.toWords(Buffer.alloc(28, 1)), 200);
    vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'http://backend.test');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('', { status })),
    );
    const response = await proxy(
      new NextRequest(`https://1694.io/dreps/${id}`),
    );
    expect(response.status).toBe(status);
    expect(response.headers.get('x-robots-tag')).toContain('noindex');
    expect(await response.text()).not.toContain('<script>');
  },
);

test('an upstream 503 for a profile renders the page instead of a 503', async () => {
  const id = bech32.encode('drep', bech32.toWords(Buffer.alloc(28, 1)), 200);
  vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'http://backend.test');
  const fetch = vi.fn().mockResolvedValue(new Response('', { status: 503 }));
  vi.stubGlobal('fetch', fetch);
  const response = await proxy(
    new NextRequest(`https://1694.io/en/dreps/${id}`),
  );
  expect(response.status).not.toBe(503);
  expect(response.headers.get('retry-after')).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('a bare profile gets the same guard outcome as its English destination', async () => {
  vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'http://backend.test');
  vi.stubEnv('PORT', 'invalid');
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  for (const id of ['%64rep_always_abstain', 'a%2541']) {
    const bare = await proxy(new NextRequest(`https://1694.io/dreps/${id}`));
    const english = await proxy(
      new NextRequest(`https://1694.io/en/dreps/${id}`),
    );
    expect(english.status).toBe(404);
    expect(bare.status).toBe(english.status);
    expect(await bare.text()).not.toContain('<script>');
  }
  expect(fetch).not.toHaveBeenCalled();
});

test('bare automatic profile IDs check the public lookup before choosing', async () => {
  vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'http://backend.test');
  const fetch = vi
    .fn()
    .mockResolvedValue(Response.json({ view: 'drep_always_abstain' }));
  vi.stubGlobal('fetch', fetch);
  const response = await proxy(
    new NextRequest('https://1694.io/dreps/drep_always_abstain'),
  );
  expect(response.status).toBe(200);
  expect(response.headers.get('x-robots-tag')).toBeNull();
  expect(fetch).toHaveBeenCalledExactlyOnceWith(
    'http://backend.test/dreps/drep_always_abstain/voter',
    expect.objectContaining({ cache: 'no-store', redirect: 'error' }),
  );
  expect(fetch.mock.calls[0][1].headers).toBeUndefined();
  expect(await response.text()).toContain('/en/dreps/drep_always_abstain');
});

test('only the ready English unfiltered list sheds the placeholder noindex header', async () => {
  for (const path of [
    '/en/cardano-governance-actions',
    '/en/cardano-governance-actions?page=2',
  ]) {
    const response = await proxy(
      new NextRequest(`https://host.invalid${path}`, { headers: { rsc: '1' } }),
    );
    expect(response.headers.get('x-robots-tag')).toBeNull();
    expect(response.headers.get('link')).toBeNull();
  }
  for (const path of [
    '/de/cardano-governance-actions',
    '/en/cardano-governance-actions?q=Amaru',
    '/en/cardano-governance-actions?type=info',
    '/en/cardano-governance-actions?sort=oldest',
  ]) {
    const response = await proxy(
      new NextRequest(`https://host.invalid${path}`, { headers: { rsc: '1' } }),
    );
    expect(response.headers.get('x-robots-tag')).toBe('noindex, follow');
  }
});

test.each(['', '/en', '/de', '/ja', '/sw', '/vi', '/zh'])(
  'entities legacy migration preserves path and query for %s GET and HEAD',
  async (prefix) => {
    for (const suffix of [
      '',
      '/kijani-labs',
      '/kijani-labs/body-of-work',
      '/kijani-labs/record',
      '/kijani-labs/edit',
      '/kijani-labs/wallets',
      '/kijani-labs/claim',
      '/kijani-labs/dispute',
      '/unknown/deep/path',
      '/logo.svg',
    ]) {
      for (const method of ['GET', 'HEAD']) {
        const query = '?q=Kijani%20%26%20日本&kind=dao&page=3&q=again';
        const request = new NextRequest(
          `https://1694.io${prefix}/cardano-funded-entities${suffix}${query}`,
          { method },
        );
        const response = await proxy(request);
        expect(response.status).toBe(308);
        const target = new URL(response.headers.get('location')!);
        expect(target.pathname).toBe(
          `${prefix}/cardano-treasury-funded-entities${suffix}`,
        );
        expect(target.search).toBe(request.nextUrl.search);
      }
    }
  },
);
test.each([
  '/en/cardano-funded-entities-extra',
  '/cardano-funded-entities-extra',
  '/fr/cardano-funded-entities',
])('does not redirect a lookalike or unsupported locale: %s', async (path) => {
  const response = await proxy(new NextRequest(`https://1694.io${path}`));
  expect(response.status).not.toBe(308);
});
