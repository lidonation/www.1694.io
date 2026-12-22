import { afterEach, expect, test, vi } from 'vitest';
import { GET as index } from '@/app/sitemap.xml/route';
import { GET as child } from '@/app/sitemaps/[name]/route';
import { isRuntimeSettingEnabled } from '@/lib/runtimeConfig.server';
import { GET as robots } from '@/app/robots.txt/route';

vi.mock('@/lib/runtimeConfig.server', () => ({
  isRuntimeSettingEnabled: vi.fn(async () => true),
}));

const origin = 'https://www.1694.io';
const request = (path: string) => new Request(`${origin}${path}`);
const file = (name: string) =>
  child(request(`/sitemaps/${name}`), {
    params: Promise.resolve({ name }),
  });
const answer = (body: unknown, status = 200) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(body, { status })),
  );

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test('serves the saved index and files on the production origin only', async () => {
  vi.stubEnv('NEXT_PUBLIC_NETWORK_ID', '1');
  answer({ files: [{ name: 'dreps-1', builtAt: '2026-12-22T00:00:00Z' }] });
  const root = await (await index(request('/sitemap.xml'))).text();
  expect(root).toContain(`<loc>${origin}/sitemaps/dreps-1.xml</loc>`);

  answer({ paths: ['/en/dreps/a&b'] });
  const body = await (await file('dreps-1.xml')).text();
  expect(body).toContain(`<loc>${origin}/en/dreps/a&amp;b</loc>`);
  expect((await file('../secret')).status).toBe(404);
});

test('nothing built is retryable, an unknown file is missing', async () => {
  vi.stubEnv('NEXT_PUBLIC_NETWORK_ID', '1');
  answer({ files: [] });
  expect((await index(request('/sitemap.xml'))).status).toBe(503);
  answer({}, 404);
  expect((await file('dreps-9.xml')).status).toBe(404);
});

test('is off on Preview and while the setting is off', async () => {
  vi.stubEnv('NEXT_PUBLIC_NETWORK_ID', '0');
  expect((await index(request('/sitemap.xml'))).status).toBe(404);
  vi.stubEnv('NEXT_PUBLIC_NETWORK_ID', '1');
  vi.mocked(isRuntimeSettingEnabled).mockResolvedValueOnce(false);
  expect((await file('dreps-1.xml')).status).toBe(404);
});

test('the production robots file points at the sitemap', async () => {
  vi.stubEnv('NEXT_PUBLIC_NETWORK_ID', '1');
  const response = await robots(request('/robots.txt'));
  expect(await response.text()).toContain(`Sitemap: ${origin}/sitemap.xml`);
});
