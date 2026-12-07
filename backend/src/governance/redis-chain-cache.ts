import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { redisConnectionOptions } from 'src/common/redis-connection';
import type { ChainCache } from './gateway-actions';

/** Gateway answers that never change, shared by every API replica. Keys are per network. */
@Injectable()
export class RedisChainCache implements ChainCache, OnModuleDestroy {
  private readonly redis: Redis;
  private readonly prefix: string;

  constructor(config: ConfigService) {
    this.redis = new Redis({
      ...redisConnectionOptions(config),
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

  async set(key: string, value: unknown): Promise<void> {
    await this.redis.set(this.prefix + key, JSON.stringify(value));
  }

  onModuleDestroy() {
    this.redis.disconnect();
  }
}
