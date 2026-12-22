import { afterEach, expect, test, vi } from 'vitest';
import { getOgImageHash } from '@/services/requests/ogImages';

vi.mock('@/constants/urls', () => ({
  urls: { baseServerUrl: 'https://api.example.test/' },
}));

afterEach(() => vi.unstubAllGlobals());

const answer = (body: unknown, status = 200) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status }));

test('reads the latest stored hash from the /og endpoint', async () => {
  const hash = 'a'.repeat(32);
  const fetcher = answer({ hash, path: 'x' });
  vi.stubGlobal('fetch', fetcher);
  await expect(
    getOgImageHash('governance-action', 'gov_action1x', 'ja'),
  ).resolves.toBe(hash);
  expect(String((fetcher.mock.calls[0] as unknown[])[0])).toBe(
    'https://api.example.test/og/governance-action/gov_action1x?locale=ja',
  );
});

test('falls back to no hash when nothing is rendered, the answer is malformed or the backend fails', async () => {
  vi.stubGlobal('fetch', answer({}, 404));
  await expect(
    getOgImageHash('governance-action', 'a', 'en'),
  ).resolves.toBeNull();
  vi.stubGlobal('fetch', answer({ hash: '../../x' }));
  await expect(
    getOgImageHash('governance-action', 'a', 'en'),
  ).resolves.toBeNull();
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new Error('timeout');
    }),
  );
  await expect(
    getOgImageHash('governance-action', 'a', 'en'),
  ).resolves.toBeNull();
});
