import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { redisConnectionOptions } from '../../common/http/shared/redis-connection';
import type { ChainCache } from './gateway-actions';

/** Shared gateway answers, with optional expiry. Keys are per network. */
@Injectable()
export class RedisChainCache implements ChainCache, OnModuleDestroy {
  private readonly redis: Redis;
  private readonly prefix: string;

  constructor(config: ConfigService) {
    this.redis = new Redis({
      ...redisConnectionOptions(config, 'cache'),
      lazyConnect: true,
      maxRetriesPerRequest: 0,
      connectTimeout: 1000,
      commandTimeout: 1500,
      retryStrategy: (attempt) => Math.min(attempt * 100, 1000),
    });
    this.redis.on('error', () => {});
    this.prefix = `chain:${config.get<string>('CARDANO_NETWORK')}:`;
  }

  async get<T>(key: string): Promise<T | null> {
    const raw = await this.redis.get(this.prefix + key);
    return raw === null ? null : (JSON.parse(raw) as T);
  }

  async set(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
    if (ttlSeconds !== undefined) {
      if (!Number.isSafeInteger(ttlSeconds) || ttlSeconds <= 0)
        throw new Error('Chain cache TTL must be a positive integer');
      await this.redis.set(
        this.prefix + key,
        JSON.stringify(value),
        'EX',
        ttlSeconds,
      );
    } else await this.redis.set(this.prefix + key, JSON.stringify(value));
  }

  onModuleDestroy() {
    this.redis.disconnect();
  }
}
