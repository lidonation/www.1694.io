import { NextRequest } from 'next/server';
import { afterEach, expect, test, vi } from 'vitest';
import { bech32 } from 'bech32';
import proxy from '@/proxy';
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test.each(['/manifest.webmanifest', '/favicon.ico', '/icons/1694-192.png'])(
  'serves metadata asset %s without a language-selection document',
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
  '/en/dreps/list?sort=votes&order=asc',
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
