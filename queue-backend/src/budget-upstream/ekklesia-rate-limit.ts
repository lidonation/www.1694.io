import { randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { ProviderDeferred } from '../blockfrost/request-budget';
import { redisConnection } from '../common/redis-connection';
import {
  EKKLESIA_URL,
  upstreamBase,
  type EkklesiaPacing,
} from './upstream-http';

// Atomically reserve one of 30 dispatches in any rolling minute. Use Redis time
// so workers with different local clocks share the same window and cooldown.
const reserve = `
local cooldown = redis.call('PTTL', KEYS[2])
if cooldown > 0 then return {cooldown, 1} end
local clock = redis.call('TIME')
local now = tonumber(clock[1]) * 1000 + math.floor(tonumber(clock[2]) / 1000)
local window = 60000
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - window)
if redis.call('ZCARD', KEYS[1]) >= 30 then
  local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
  return {tonumber(oldest[2]) + window - now, 0}
end
redis.call('ZADD', KEYS[1], now, ARGV[1])
redis.call('PEXPIRE', KEYS[1], window)
return {0, 0}
`;

const cooldown = `
if redis.call('PTTL', KEYS[1]) < tonumber(ARGV[1]) then
  redis.call('SET', KEYS[1], '1', 'PX', ARGV[1])
end
return 1
`;

@Injectable()
export class EkklesiaRateLimit implements EkklesiaPacing, OnModuleDestroy {
  private readonly redis: Redis;
  private readonly windowKey: string;
  private readonly cooldownKey: string;

  constructor(config: ConfigService) {
    const host = upstreamBase(
      config,
      'EKKLESIA_API_URL',
      EKKLESIA_URL,
    ).hostname;
    // Same host shares a quota even when two callers use different API paths.
    const prefix = `1694:budget-upstream:{ekklesia:${host}}`;
    this.windowKey = `${prefix}:window`;
    this.cooldownKey = `${prefix}:cooldown`;
    this.redis = new Redis({
      ...redisConnection(config, 'limits'),
      lazyConnect: true,
      connectTimeout: 5_000,
      commandTimeout: 5_000,
      maxRetriesPerRequest: 1,
      autoResendUnfulfilledCommands: false,
    });
  }

  async acquire(): Promise<void> {
    for (;;) {
      const [delay, providerCooldown] = (await this.redis
        .eval(reserve, 2, this.windowKey, this.cooldownKey, randomUUID())
        .catch(() => {
          // Never bypass the global cap when Redis is unavailable.
          throw new ProviderDeferred(
            'ekklesia',
            'transient',
            Date.now() + 60_000,
          );
        })) as [number, number];
      if (providerCooldown)
        throw new ProviderDeferred(
          'ekklesia',
          'throttle',
          Date.now() + delay,
          429,
        );
      if (!delay) return;
      await setTimeout(delay);
    }
  }

  async defer(delayMs: number): Promise<void> {
    await this.redis.eval(cooldown, 1, this.cooldownKey, delayMs);
  }

  onModuleDestroy(): void {
    this.redis.disconnect();
  }
}
