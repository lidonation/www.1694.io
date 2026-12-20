import {
  METADATA_RATE_MAX_ATTEMPTS,
  METADATA_RATE_WINDOW_MS,
} from 'src/common/metadata-limits';
import {
  CanActivate,
  ExecutionContext,
  HttpException,
  Injectable,
  OnModuleDestroy,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import Redis from 'ioredis';
import type { Request, Response } from 'express';
import { redisConnectionOptions } from 'src/common/redis-connection';

// Fixed window: the first hit (or a key that somehow lost its expiry) starts
// the window. Returns the count and the milliseconds left in the window.
const increment = `local n = redis.call('INCR', KEYS[1])
local ttl = redis.call('PTTL', KEYS[1])
if n == 1 or ttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return {n, ttl}`;

@Injectable()
export class MetadataRateGuard implements CanActivate, OnModuleDestroy {
  private readonly redis: Redis;
  constructor(config: ConfigService) {
    this.redis = new Redis({
      ...redisConnectionOptions(config, 'limits'),
      lazyConnect: true,
      maxRetriesPerRequest: 0,
      connectTimeout: 1000,
      commandTimeout: 1500,
      retryStrategy: (attempt) => Math.min(attempt * 100, 1000),
    });
    // Connection failures are returned as a safe 503, without logging credentials.
    this.redis.on('error', () => {});
  }
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest<Request & { user?: { stakeKey?: string } }>();
    if (!req.user?.stakeKey) throw new UnauthorizedException();
    const key = createHash('sha256').update(req.user.stakeKey).digest('hex');
    let count: number;
    let remainingMs: number;
    try {
      const reply = await this.redis.eval(
        increment,
        1,
        `metadata:validate:${key}`,
        METADATA_RATE_WINDOW_MS,
      );
      if (!Array.isArray(reply)) throw new Error('Invalid limiter result');
      count = Number(reply[0]);
      remainingMs = Number(reply[1]);
      if (
        !Number.isSafeInteger(count) ||
        count < 1 ||
        !Number.isSafeInteger(remainingMs)
      )
        throw new Error('Invalid limiter result');
    } catch {
      throw new ServiceUnavailableException(
        'Metadata validation is temporarily unavailable',
      );
    }
    if (count > METADATA_RATE_MAX_ATTEMPTS) {
      http
        .getResponse<Response>()
        .setHeader(
          'Retry-After',
          String(
            Math.ceil(
              Math.min(Math.max(remainingMs, 1), METADATA_RATE_WINDOW_MS) /
                1000,
            ),
          ),
        );
      throw new HttpException('Too many metadata validation requests', 429);
    }
    return true;
  }
  onModuleDestroy() {
    this.redis.disconnect();
  }
}
