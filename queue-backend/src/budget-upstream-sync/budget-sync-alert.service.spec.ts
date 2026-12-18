import { ConfigService } from '@nestjs/config';
import { afterEach, expect, it, vi } from 'vitest';
import { BudgetSyncAlertService } from './budget-sync-alert.service';

const webhook = 'https://hooks.slack.com/services/T_TEST/B_TEST/example';
const setup = (url: string) => {
  const query = vi
    .fn()
    .mockResolvedValue([
      { group_slug: 'intersect', cycle_slug: '2026', observed_version: 2 },
    ]);
  const service = new BudgetSyncAlertService(
    { query } as never,
    new ConfigService({
      CARDANO_NETWORK: 'preview',
      BUDGET_UPSTREAM_ALERT_SLACK_WEBHOOK_URL: url,
    }),
  );
  const error = vi
    .spyOn(service['logger'], 'error')
    .mockImplementation(() => {});
  const warn = vi.spyOn(service['logger'], 'warn').mockImplementation(() => {});
  return { service, error, warn, query };
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it.each([undefined, 'false', 'true'])(
  'checks independently of sync jobs with flag %s and stops on shutdown',
  async (flag) => {
    vi.useFakeTimers();
    vi.stubEnv('BUDGET_UPSTREAM_SYNC_ENABLED', flag);
    const { service } = setup('');
    const report = vi.spyOn(service, 'report').mockResolvedValue(undefined);
    service.onModuleInit();
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    service.onModuleDestroy();
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(report).toHaveBeenCalledTimes(flag === 'true' ? 2 : 0);
  },
);

it('sends an alert to the configured endpoint without permitting redirects', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response('ok'));
  vi.stubGlobal('fetch', fetch);
  const { service, error, warn } = setup(webhook);
  await service.report();
  expect(fetch).toHaveBeenCalledExactlyOnceWith(
    webhook,
    expect.objectContaining({
      method: 'POST',
      redirect: 'error',
      body: expect.stringContaining(
        '[preview] Intersect budget sync: intersect/2026',
      ),
    }),
  );
  expect(error).toHaveBeenCalledOnce();
  expect(warn).not.toHaveBeenCalled();
});

it('logs every claimed cycle before waiting on Slack', async () => {
  const { service, error, query } = setup(webhook);
  query.mockResolvedValueOnce(
    ['one', 'two'].map((cycle_slug) => ({
      group_slug: 'intersect',
      cycle_slug,
      observed_version: null,
    })),
  );
  const counts: number[] = [];
  vi.stubGlobal('fetch', () => {
    counts.push(error.mock.calls.length);
    return Promise.resolve(new Response('ok'));
  });
  await service.report();
  expect(counts).toEqual([2, 2]);
});

it('reports failed delivery without logging the secret or throwing', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error(webhook)));
  const { service, warn } = setup(webhook);
  await service.report();
  expect(warn).toHaveBeenCalledExactlyOnceWith(
    'Could not deliver Intersect budget sync alert for intersect/2026',
  );
});

it.each(['', 'https://hooks.slack.com.example.org/services/a/b/c'])(
  'does not deliver to %s',
  async (url) => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const { service, error } = setup(url);
    await service.report();
    expect(fetch).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledOnce();
  },
);
