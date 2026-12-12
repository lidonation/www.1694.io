/** @vitest-environment node */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { getPublicHomeMetrics } from '@/services/requests/getPublicHomeMetrics';
import { homeMetricsFixture as metrics } from '../fixtures/homeMetrics';
const fetcher = vi.fn();
vi.mock('@/constants/urls', () => ({
  urls: { baseServerUrl: 'https://api.example/base/' },
}));
beforeEach(() => {
  vi.stubGlobal('fetch', fetcher);
  fetcher.mockReset();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

test('loads only allowlisted public figures without forwarding a session or caching HTML', async () => {
  fetcher.mockResolvedValue({
    ok: true,
    json: async () => ({
      ...metrics,
      owner: 'PRIVATE',
      treasury: { ...metrics.treasury, privateKey: 'PRIVATE' },
    }),
  });
  expect(await getPublicHomeMetrics()).toEqual(metrics);
  const [url, options] = fetcher.mock.calls[0];
  expect(String(url)).toBe('https://api.example/base/misc/metrics?scope=home');
  expect(options).toMatchObject({
    cache: 'no-store',
    redirect: 'error',
    headers: { Accept: 'application/json' },
  });
  expect(Object.keys(options.headers)).toEqual(['Accept']);
  expect(options.signal).toBeInstanceOf(AbortSignal);
});
test.each([
  ['release backend', { ...metrics }],
  [
    'legacy minimal',
    {
      totalRegisteredDReps: 1204,
      totalActiveDReps: 812,
      totalLiveStake: 1000000,
      totalProposals: 63,
      totalVotingPower: 2000000,
      totalRegisteredStakeAddresses: 42,
    },
  ],
])(
  'accepts the %s wire shape without totalGovernanceActions',
  async (_, body) => {
    fetcher.mockResolvedValue({ ok: true, json: async () => body });
    expect(await getPublicHomeMetrics()).toEqual(body);
  },
);
test.each(['non-ok', 'invalid', 'negative', 'throw'] as const)(
  'isolates a %s response',
  async (kind) => {
    if (kind === 'throw') fetcher.mockRejectedValue(new Error('offline'));
    else
      fetcher.mockResolvedValue({
        ok: kind !== 'non-ok',
        json: async () =>
          kind === 'invalid'
            ? {}
            : { ...metrics, totalActiveDReps: kind === 'negative' ? -1 : 812 },
      });
    expect(await getPublicHomeMetrics()).toBeUndefined();
  },
);
test('sets a five-second timeout and isolates an aborted request', async () => {
  const timeout = vi
    .spyOn(AbortSignal, 'timeout')
    .mockReturnValue(AbortSignal.abort());
  fetcher.mockImplementation((_url, { signal }) =>
    Promise.reject(signal.reason),
  );
  expect(await getPublicHomeMetrics()).toBeUndefined();
  expect(timeout).toHaveBeenCalledWith(5000);
  timeout.mockRestore();
});

test('accepts metrics without a network live stake, which the gateway does not serve', async () => {
  const { metricsResponse } = await import('@/lib/metricsResponse');
  const { homeMetricsFixture } = await import('../fixtures/homeMetrics');
  expect(
    metricsResponse.parse({ ...homeMetricsFixture, totalLiveStake: null })
      .totalLiveStake,
  ).toBeNull();
});

test('keeps the gateway stale label, which turns the source line into a warning', async () => {
  const { metricsResponse } = await import('@/lib/metricsResponse');
  const { homeMetricsFixture } = await import('../fixtures/homeMetrics');
  expect(
    metricsResponse.parse({ ...homeMetricsFixture, gatewayStale: true })
      .gatewayStale,
  ).toBe(true);
});
