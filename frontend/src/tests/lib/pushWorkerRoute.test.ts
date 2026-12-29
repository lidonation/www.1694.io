import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { offlinePage } from '@/lib/offlinePage';

/** The worker one container serves with these settings. */
async function serve(settings: Record<string, string> = {}) {
  vi.resetModules();
  for (const [key, value] of Object.entries(settings)) vi.stubEnv(key, value);
  const { GET } = await import('@/app/api/push-worker/route');
  const response = await GET();
  vi.unstubAllEnvs();
  return { response, text: await response.text() };
}
beforeEach(() => vi.stubEnv('NEXT_PUBLIC_RELEASE_VERSION', undefined));
afterEach(() => vi.unstubAllEnvs());

test('serves a script that no cache may keep, with both marks filled in', async () => {
  const { response, text } = await serve();
  expect(response.headers.get('Content-Type')).toContain('text/javascript');
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(text).not.toMatch(/__[A-Z_]+__/);
  expect(text).toContain(JSON.stringify(await offlinePage()));
  expect(() => new Function('self', text)).not.toThrow();
});

test('changes with the release, the build and the public settings only', async () => {
  const release = { NEXT_PUBLIC_RELEASE_VERSION: 'v2.56.0' };
  const { text } = await serve(release);
  expect((await serve(release)).text).toBe(text);
  expect((await serve({ ...release, OTHER: 'x' })).text).toBe(text);
  for (const change of [
    { NEXT_PUBLIC_RELEASE_VERSION: 'v2.57.0' },
    { ...release, NEXT_PUBLIC_BUILD_NUMBER: '2' },
    { ...release, NEXT_PUBLIC_NETWORK_ID: '7' },
  ])
    expect((await serve(change)).text).not.toBe(text);
});
