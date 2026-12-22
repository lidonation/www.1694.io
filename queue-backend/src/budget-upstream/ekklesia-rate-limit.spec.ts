import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { expect, it, vi } from 'vitest';
import { redisDb } from '../common/redis-connection';
import { EkklesiaRateLimit } from './ekklesia-rate-limit';
import { EkklesiaClient } from './ekklesia.client';

it.runIf(Boolean(process.env.QUOTA_TEST_REDIS_HOST))(
  'paces three pages and 230 voter details through the same rolling quota',
  async () => {
    const host = `test-${randomUUID()}.invalid`;
    const windowKey = `1694:budget-upstream:{ekklesia:${host}}:window`;
    const config = new ConfigService({
      EKKLESIA_API_URL: `https://${host}/api/v0`,
      REDIS_HOST: process.env.QUOTA_TEST_REDIS_HOST,
      REDIS_PORT: Number(process.env.QUOTA_TEST_REDIS_PORT ?? 6379),
    });
    const redis = new Redis({
      host: config.get('REDIS_HOST'),
      port: config.get('REDIS_PORT'),
      db: redisDb(config, 'limits'),
    });
    const pacing = new EkklesiaRateLimit(config);
    const voters = Array.from({ length: 230 }, (_, i) => ({
      userId: `voter${i}`,
    }));
    const delays: number[] = [];
    const counts: number[] = [];
    wait.mockImplementation(async (delay) => {
      delays.push(delay);
      // Advance the already-reserved scores instead of sleeping in real time.
      await redis.eval(
        `
        local entries = redis.call('ZRANGE', KEYS[1], 0, -1, 'WITHSCORES')
        for i = 1, #entries, 2 do
          redis.call('ZADD', KEYS[1], tonumber(entries[i + 1]) - tonumber(ARGV[1]), entries[i])
        end
      `,
        1,
        windowKey,
        delay,
      );
    });
    const fetch = vi.fn<typeof globalThis.fetch>(async (url) => {
      counts.push(await redis.zcard(windowKey));
      const parsed = new URL(String(url));
      if (parsed.pathname.endsWith('/voters')) {
        const page = Number(parsed.searchParams.get('page'));
        return Response.json({
          data: voters.slice((page - 1) * 100, page * 100),
          pagination: { page, limit: 100, total: voters.length, totalPages: 3 },
        });
      }
      return Response.json({
        userId: parsed.pathname.split('/').pop(),
        votes: [],
      });
    });
    try {
      const client = new EkklesiaClient(config, pacing, fetch);
      const listing = await client.listVoters();
      for (const { userId } of listing.data) await client.getVoter(userId);
      expect(fetch).toHaveBeenCalledTimes(233);
      expect(delays.reduce((sum, delay) => sum + delay, 0)).toBeGreaterThan(
        7 * 59_000,
      );
      expect(Math.max(...counts)).toBe(30);
      expect(Math.min(...counts)).toBeGreaterThan(0);
    } finally {
      wait.mockReset();
      pacing.onModuleDestroy();
      try {
        await redis.del(windowKey);
      } finally {
        redis.disconnect();
      }
    }
  },
);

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
      db: redisDb(config, 'limits'),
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
