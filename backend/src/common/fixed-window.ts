import type { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { redisConnectionOptions } from './redis-connection';

// The first hit (or a key that somehow lost its expiry) starts the window.
// Returns the count and the milliseconds left in the window.
const increment = `local n = redis.call('INCR', KEYS[1])
local ttl = redis.call('PTTL', KEYS[1])
if n == 1 or ttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return {n, ttl}`;

/** A Redis client for limits: it gives up soon, so its caller can refuse. */
export const limitsRedis = (config: ConfigService) => {
  const redis = new Redis({
    ...redisConnectionOptions(config, 'limits'),
    lazyConnect: true,
    maxRetriesPerRequest: 0,
    connectTimeout: 1000,
    commandTimeout: 1500,
    retryStrategy: (attempt) => Math.min(attempt * 100, 1000),
  });
  // Each command reports its own failure, without logging credentials.
  redis.on('error', () => {});
  return redis;
};

/** Counts one hit on `key`, on every pod together. Rejects when it cannot. */
export async function countInWindow(
  redis: Pick<Redis, 'eval'>,
  key: string,
  windowMs: number,
): Promise<{ count: number; secondsLeft: number }> {
  const reply = await redis.eval(increment, 1, key, windowMs);
  const [count, remainingMs] = Array.isArray(reply) ? reply.map(Number) : [];
  if (
    !Number.isSafeInteger(count) ||
    count < 1 ||
    !Number.isSafeInteger(remainingMs)
  )
    throw new Error('Invalid limiter result');
  return {
    count,
    secondsLeft: Math.ceil(Math.min(Math.max(remainingMs, 1), windowMs) / 1000),
  };
}
