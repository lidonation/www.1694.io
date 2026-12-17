import { afterEach, expect, test, vi } from 'vitest';
import { GET as sitemap } from '@/app/sitemap.xml/route';
import { GET as robots } from '@/app/robots.txt/route';
import { resetRuntimeConfigCache } from '@/lib/runtimeConfig.server';
import { publicSitemapInventory } from '@/lib/sitemapInventory';

vi.mock('@/constants/urls', () => ({ CONFIGURED_NETWORK: 'mainnet' }));

vi.mock('@/lib/sitemapInventory', () => ({
  sitemapOrigin: () => 'https://www.1694.io',
  publicSitemapInventory: vi.fn(async () => ['https://www.1694.io/en']),
}));
afterEach(() => {
  resetRuntimeConfigCache();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

function enable() {
  vi.stubEnv('SITEMAP_ENABLED', 'true');
  vi.stubEnv('NEXT_PUBLIC_NETWORK_ID', '1');
}

test('Preview and disabled requests cannot generate or advertise production inventory', async () => {
  enable();
  for (const origin of ['https://preview.1694.io', 'https://www.1694.io']) {
    if (origin.includes('www')) vi.stubEnv('SITEMAP_ENABLED', 'false');
    const response = await sitemap(new Request(`${origin}/sitemap.xml`));
    expect(response.status).toBe(404);
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex');
    expect(
      await (await robots(new Request(`${origin}/robots.txt`))).text(),
    ).not.toContain('Sitemap:');
  }
  expect(publicSitemapInventory).not.toHaveBeenCalled();
});

test('production XML and app robots share one trusted sitemap address', async () => {
  enable();
  const response = await sitemap(
    new Request('https://www.1694.io/sitemap.xml'),
  );
  expect(response.status).toBe(200);
  expect(response.headers.get('Content-Type')).toContain('application/xml');
  const doc = new DOMParser().parseFromString(
    await response.text(),
    'application/xml',
  );
  expect(doc.querySelector('loc')?.textContent).toBe('https://www.1694.io/en');
  const body = await (
    await robots(new Request('https://www.1694.io/robots.txt'))
  ).text();
  expect(body).toBe(
    'User-agent: *\nAllow: /\n\nSitemap: https://www.1694.io/sitemap.xml\n',
  );
});

test('unavailable public data is retryable, never an empty successful sitemap', async () => {
  enable();
  vi.mocked(publicSitemapInventory).mockRejectedValueOnce(new Error('offline'));
  const response = await sitemap(
    new Request('https://www.1694.io/sitemap.xml'),
  );
  expect(response.status).toBe(503);
  expect(response.headers.get('Retry-After')).toBe('300');
  expect(response.headers.get('Cache-Control')).toBe('no-store');
});

test('one running artifact advertises and serves a new revision, then stops after rollback', async () => {
  vi.useFakeTimers();
  vi.stubEnv('NEXT_PUBLIC_NETWORK_ID', '1');
  vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'http://api.example.test');
  let revision = 1;
  let enabled = false;
  const fetchConfig = vi.fn(async () =>
    Response.json({
      schema: 1,
      revision,
      status: 'fresh',
      overrides: { sitemap: enabled },
    }),
  );
  vi.stubGlobal('fetch', fetchConfig);
  const xml = () => sitemap(new Request('https://www.1694.io/sitemap.xml'));
  const robotsBody = async () =>
    (await robots(new Request('https://www.1694.io/robots.txt'))).text();
  expect((await xml()).status).toBe(404);
  expect(await robotsBody()).not.toContain('Sitemap:');
  revision++;
  enabled = true;
  vi.advanceTimersByTime(15_001);
  const published = await xml();
  expect(published.status).toBe(200);
  expect(published.headers.get('Cache-Control')).toBe('no-store');
  expect(await robotsBody()).toContain('Sitemap:');
  revision++;
  enabled = false;
  vi.advanceTimersByTime(15_001);
  expect((await xml()).status).toBe(404);
  expect(await robotsBody()).not.toContain('Sitemap:');
  expect(fetchConfig).toHaveBeenCalledTimes(3);
});
