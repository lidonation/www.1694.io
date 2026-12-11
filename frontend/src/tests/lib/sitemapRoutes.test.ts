import { afterEach, expect, test, vi } from 'vitest';
import { GET as sitemap } from '@/app/sitemap.xml/route';
import { GET as robots } from '@/app/robots.txt/route';
import { publicSitemapInventory } from '@/lib/sitemapInventory';

vi.mock('@/lib/sitemapInventory', () => ({
  sitemapOrigin: () => 'https://www.1694.io',
  publicSitemapInventory: vi.fn(async () => ['https://www.1694.io/en']),
}));
afterEach(() => {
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
      await robots(new Request(`${origin}/robots.txt`)).text(),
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
  const body = await robots(
    new Request('https://www.1694.io/robots.txt'),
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
