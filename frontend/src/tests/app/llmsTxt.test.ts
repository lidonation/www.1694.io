import { afterEach, expect, test, vi } from 'vitest';
import { GET } from '@/app/llms.txt/route';
import { bareCanonicalPath, indexableBareRoutes } from '@/i18n/bareRoutes';
import { publicOrigin } from '@/lib/publicMetadata';
import { isRuntimeSettingEnabled } from '@/lib/runtimeConfig.server';

vi.mock('@/lib/runtimeConfig.server', () => ({
  isRuntimeSettingEnabled: vi.fn(async () => true),
}));
afterEach(() => {
  vi.mocked(isRuntimeSettingEnabled).mockReset().mockResolvedValue(true);
});

test('llms.txt names the site, then links to the agents page and other public pages', async () => {
  const response = await GET();
  expect(response.headers.get('content-type')).toMatch(/^text\/plain/);
  const text = await response.text();
  expect(text).toMatch(/^# 1694\.io\n\n> .+\n/);
  const english = `${publicOrigin()}/en`;
  const paths = [...text.matchAll(/^- \[[^\]]+\]\((\S+)\): .+$/gm)].map(
    ([, url]) => url.replace(english, ''),
  );
  expect(paths[0]).toBe('/learn/ai-agents');
  // Each one is a real page that search engines may list.
  expect(paths.map((path) => bareCanonicalPath(path, ''))).toEqual(paths);
  expect(paths).toContain('/analytics/treasury-before-governance');
  // A new Learn page must be added here too.
  expect(paths).toEqual(
    expect.arrayContaining(
      indexableBareRoutes.filter((route) => route.startsWith('/learn/')),
    ),
  );
});

test('llms.txt offers the server only while it is on', async () => {
  const offer = 'An agent can read this data through an MCP server';
  const on = await (await GET()).text();
  expect(isRuntimeSettingEnabled).toHaveBeenCalledWith('mcp-server');
  expect(on).toContain(offer);
  expect(on).not.toContain('turned off');

  vi.mocked(isRuntimeSettingEnabled).mockResolvedValue(false);
  const off = await (await GET()).text();
  expect(off).toContain('turned off right now');
  expect(off).not.toContain(offer);
});
