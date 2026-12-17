import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { expect, it, vi } from 'vitest';
import { EkklesiaRateLimit } from './ekklesia-rate-limit';

const wait = vi.hoisted(() => vi.fn<(delay: number) => Promise<void>>());
vi.mock('node:timers/promises', () => ({ setTimeout: wait }));

it.runIf(Boolean(process.env.QUOTA_TEST_REDIS_HOST))(
  'shares 30 reservations and the provider cooldown across Redis connections',
  async () => {
    const host = `test-${randomUUID()}.invalid`;
    const prefix = `1694:budget-upstream:{ekklesia:${host}}`;
    const config = new ConfigService({
      EKKLESIA_API_URL: `https://${host}/api/v0`,
      REDIS_HOST: process.env.QUOTA_TEST_REDIS_HOST,
      REDIS_PORT: Number(process.env.QUOTA_TEST_REDIS_PORT ?? 6379),
    });
    const inspector = new Redis({
      host: config.get('REDIS_HOST'),
      port: config.get('REDIS_PORT'),
      maxRetriesPerRequest: 1,
    });
    const a = new EkklesiaRateLimit(config);
    const b = new EkklesiaRateLimit(config);
    const windowKey = `${prefix}:window`;
    const cooldownKey = `${prefix}:cooldown`;
    let resume: () => void;
    wait.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resume = resolve;
        }),
    );
    try {
      await Promise.all(
        Array.from({ length: 30 }, (_, i) => (i % 2 ? a : b).acquire()),
      );
      const queued = b.acquire();
      await vi.waitFor(() => expect(wait).toHaveBeenCalledOnce());
      expect(wait.mock.calls[0][0]).toBeGreaterThan(50_000);
      expect(await inspector.zcard(windowKey)).toBe(30);
      // Advance the oldest reservation out of the rolling window without a 60s sleep.
      const [oldest] = await inspector.zrange(windowKey, '0', '0');
      await inspector.zadd(windowKey, '0', oldest);
      resume();
      await queued;
      expect(await inspector.zcard(windowKey)).toBe(30);
      await a.defer(12_000);
      await b.defer(1_000);
      expect(await inspector.pttl(cooldownKey)).toBeGreaterThan(10_000);
      await expect(b.acquire()).rejects.toMatchObject({
        scope: 'ekklesia',
        reason: 'throttle',
      });
    } finally {
      a.onModuleDestroy();
      b.onModuleDestroy();
      try {
        await inspector.del(windowKey, cooldownKey);
      } finally {
        inspector.disconnect();
      }
    }
  },
);
