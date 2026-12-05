import { afterEach, expect, test, vi } from 'vitest';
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
      'https://untrusted.invalid/de/cardano-treasury-funded-entities/kijani-labs/edit?private=secret',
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
    '/de/cardano-treasury-funded-entities/kijani-labs/edit',
  );
  expect(target.search).not.toContain('secret');
  expect(init.credentials).toBe('omit');
  expect(init.headers).toEqual({ Accept: 'text/html' });
});
test('HEAD and client navigation never render loopback', async () => {
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  const url = new URL(
    'https://site.test/en/cardano-treasury-funded-entities/example',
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
    new URL('https://site.test/en/cardano-treasury-funded-entities/example'),
  );
  expect(response?.status).toBe(404);
  const html = await response?.text();
  expect(html).toContain('noindex');
  expect(html).toContain('Page not found');
});

test('published directory passes through for GET and HEAD while child pages stay guarded', async () => {
  const url = new URL(
    'https://site.test/en/cardano-treasury-funded-entities?q=ada',
  );
  expect(await entityRouteResponse(url)).toBeNull();
  expect(await entityRouteResponse(url, { head: true })).toBeNull();
});
