import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { redisConnectionOptions } from '../../../common/http/shared/redis-connection';
import { handleRuntime } from './handle-contract';

const WAIT_MS = 750;
const DISPATCH_MARGIN_MS = 50;
const MAX_WAITERS = 32;
const POLL_MS = 50;

// One atomic admission decision on Redis's clock. Deadlines double as queue
// scores, and abandoned tickets are pruned even if their worker disappears.
const ADMIT = `
local clock = redis.call('TIME')
local now = tonumber(clock[1]) * 1000 + math.floor(tonumber(clock[2]) / 1000)
local ticket = ARGV[1]
local remaining = tonumber(ARGV[2])
local pause = redis.call('PTTL', KEYS[3])
if pause >= remaining then
  redis.call('ZREM', KEYS[1], ticket)
  return -1
end
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now)
if not redis.call('ZSCORE', KEYS[1], ticket) then
  if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[4]) then return -1 end
  redis.call('ZADD', KEYS[1], now + remaining, ticket)
  redis.call('PEXPIRE', KEYS[1], tonumber(ARGV[5]))
end
if redis.call('ZRANK', KEYS[1], ticket) ~= 0 then return tonumber(ARGV[6]) end
local delay = math.max(pause, redis.call('PTTL', KEYS[2]))
if delay >= remaining then
  redis.call('ZREM', KEYS[1], ticket)
  return -1
end
if delay >= 0 then return math.max(1, delay) end
redis.call('SET', KEYS[2], '1', 'PX', ARGV[3])
redis.call('ZREM', KEYS[1], ticket)
return 0
`;

const COOLDOWN = `
if redis.call('PTTL', KEYS[1]) < tonumber(ARGV[1]) then
  redis.call('SET', KEYS[1], '1', 'PX', ARGV[1])
end
return 1
`;

@Injectable()
export class HandleRequestQueue implements OnModuleDestroy {
  private readonly redis?: Redis;
  private readonly keys?: [string, string, string];
  private readonly spacing: number;
  private waiters = 0;

  constructor(config: ConfigService) {
    const { enabled, network, selfHosted } = handleRuntime(config);
    // The public API publishes 5 per second; our own instance has no such cap.
    const [fallback, max] = selfHosted ? [50, 100] : [4, 4];
    const rate =
      config.get<string>('ADA_HANDLE_REQUESTS_PER_SECOND') || String(fallback);
    if (!/^\d+$/.test(rate) || +rate < 1 || +rate > max)
      throw new Error(
        `ADA_HANDLE_REQUESTS_PER_SECOND must be 1 through ${max}`,
      );
    this.spacing = Math.ceil((1000 + DISPATCH_MARGIN_MS) / +rate);
    if (!enabled || !network) return;

    const key = `ada-handle:{${network}}`;
    this.keys = [`${key}:queue`, `${key}:spacing`, `${key}:cooldown`];
    this.redis = new Redis({
      ...redisConnectionOptions(config, 'limits'),
      lazyConnect: true,
      connectTimeout: 250,
      commandTimeout: 250,
      maxRetriesPerRequest: 0,
      autoResendUnfulfilledCommands: false,
      retryStrategy: (attempt) => Math.min(attempt * 100, 1000),
    });
    this.redis.on('error', () => {});
  }

  async acquire(): Promise<boolean> {
    if (!this.redis || !this.keys || this.waiters >= MAX_WAITERS) return false;
    const ticket = randomUUID();
    const expires = performance.now() + WAIT_MS;
    this.waiters++;
    try {
      // Connect first so a cold socket never makes a fresh permit look stale.
      if (this.redis.status === 'wait') await this.redis.connect();
      while (true) {
        const started = performance.now();
        const remaining = Math.floor(expires - started);
        if (remaining <= 0) return false;
        const decision = await this.redis.eval(
          ADMIT,
          this.keys.length,
          ...this.keys,
          ticket,
          remaining,
          this.spacing,
          MAX_WAITERS,
          WAIT_MS,
          POLL_MS,
        );
        if (decision === 0) {
          // Do not turn an old permit into a burst after a stall.
          const now = performance.now();
          return now < expires && now - started <= DISPATCH_MARGIN_MS;
        }
        if (decision === -1) return false;
        if (typeof decision !== 'number' || decision <= 0) {
          throw new Error('Invalid Handle queue decision');
        }
        await sleep(
          Math.min(decision, POLL_MS, Math.max(0, expires - performance.now())),
        );
      }
    } finally {
      this.waiters--;
    }
  }

  async backoff(delay: number): Promise<void> {
    if (!this.redis || !this.keys) return;
    await this.redis.eval(COOLDOWN, 1, this.keys[2], delay);
  }

  onModuleDestroy() {
    this.redis?.disconnect();
  }
}
