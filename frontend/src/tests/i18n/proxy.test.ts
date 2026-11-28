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
