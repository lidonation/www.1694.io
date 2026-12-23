import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { longestGapSeconds, RecurringRuns } from './recurring-runs';

const NOW = 1_800_000_000_000;

const hash = (saved: Record<string, string> = {}) => ({
  saved,
  hgetall: vi.fn(async () => ({ ...saved })),
  hset: vi.fn(async (_key: string, field: string, value: number) => {
    saved[field] = String(value);
    return 1;
  }),
  hsetnx: vi.fn(async (_key: string, field: string, value: number) => {
    saved[field] ??= String(value);
    return 1;
  }),
  hdel: vi.fn(async (_key: string, field: string) => {
    delete saved[field];
    return 1;
  }),
});

const runs = (redis: ReturnType<typeof hash>) =>
  new RecurringRuns(redis as never, { getProviders: () => [] } as never);

describe('longestGapSeconds', () => {
  it.each([
    [{ every: 3000 }, 3],
    [{ pattern: '*/1 * * * *' }, 60],
    [{ pattern: '10,40 * * * *' }, 1800],
    [{ pattern: '5,15 * * * *' }, 3000],
    [{ pattern: '50 4 * * *' }, 86_400],
    [{ pattern: '*/5 8-18 * * *' }, 13 * 3600 + 300],
  ])('%o is %i seconds', (schedule, seconds) => {
    expect(longestGapSeconds(schedule)).toBe(seconds);
  });
});

describe('RecurringRuns', () => {
  it('reports the last success of every watched job', async () => {
    const service = runs(hash({ 'sitemap/hourly': String(NOW - 5000) }));
    service.watch('sitemap', 'hourly', { pattern: '25 * * * *' });
    expect(await service.read(NOW)).toEqual([
      {
        queue: 'sitemap',
        id: 'hourly',
        gapSeconds: 3600,
        lastSuccess: NOW - 5000,
      },
    ]);
  });

  it('counts a job that never succeeded from when it was first watched', async () => {
    const redis = hash();
    const service = runs(redis);
    service.watch('sitemap', 'hourly', { pattern: '25 * * * *' });
    await service.read(NOW);
    const [later] = await service.read(NOW + 60_000);
    expect(later.lastSuccess).toBe(NOW);
  });

  it('saves only finished recurring runs', async () => {
    const redis = hash();
    const service = runs(redis);
    const worker = Object.assign(new EventEmitter(), { name: 'sitemap' });
    service.follow(worker as never);
    worker.emit('completed', { finishedOn: NOW });
    worker.emit('failed', { repeatJobKey: 'hourly', finishedOn: NOW });
    expect(redis.hset).not.toHaveBeenCalled();
    worker.emit('completed', { repeatJobKey: 'hourly', finishedOn: NOW });
    expect(redis.saved).toEqual({ 'sitemap/hourly': String(NOW) });
  });

  it('forgets a dropped job', async () => {
    const redis = hash({ 'sitemap/hourly': '1' });
    const service = runs(redis);
    service.watch('sitemap', 'hourly', { pattern: '25 * * * *' });
    await service.forget('sitemap', 'hourly');
    expect(await service.read(NOW)).toEqual([]);
    expect(redis.saved).toEqual({});
  });
});
