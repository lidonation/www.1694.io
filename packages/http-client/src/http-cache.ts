import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { redisConnectionOptions } from './redis-connection';
import {
  DEFAULT_HTTP_CACHE_MAX_BYTES,
  DEFAULT_HTTP_CACHE_TTL_SECONDS,
  type HttpCacheSettings,
  parseUpstreamTtls,
} from './http-cache-policy';

/** What is kept for one upstream answer: the raw body before axios parses it. */
export interface CachedResponse {
  status: number;
  statusText: string;
  headers: Record<string, string>;
  /** utf8 text, or base64 when `binary`. */
  body: string;
  binary: boolean;
}

export interface HttpCacheStore {
  get(key: string): Promise<CachedResponse | null>;
  set(key: string, value: CachedResponse, ttlSeconds: number): Promise<void>;
}

export const httpCacheSettings = (
  config: ConfigService,
  upstreamDefaults: Readonly<Record<string, number>> = {},
): HttpCacheSettings => {
  const seconds = (name: string, fallback: number) => {
    const raw = config.get<string | number>(name);
    if (raw === undefined || raw === '') return fallback;
    const value = Number(raw);
    if (!Number.isSafeInteger(value) || value < 0)
      throw new Error(`${name} must be a whole number of seconds`);
    return value;
  };
  return {
    // On by default; only an explicit HTTP_CACHE_ENABLED=false turns it off.
    enabled: config.get<string>('HTTP_CACHE_ENABLED') !== 'false',
    defaultTtl: seconds(
      'HTTP_CACHE_DEFAULT_TTL_SECONDS',
      DEFAULT_HTTP_CACHE_TTL_SECONDS,
    ),
    upstreamTtls: parseUpstreamTtls(
      config.get<string>('HTTP_CACHE_TTLS'),
      upstreamDefaults,
    ),
    maxBytes: seconds('HTTP_CACHE_MAX_BYTES', DEFAULT_HTTP_CACHE_MAX_BYTES),
  };
};

/**
 * Shared Redis store for outbound HTTP answers (cache database). Every
 * failure reads as a miss: a cache outage must never fail a request.
 */
@Injectable()
export class RedisHttpCacheStore implements HttpCacheStore, OnModuleDestroy {
  private readonly logger = new Logger('HttpCache');
  private readonly redis: Redis;
  private warned = false;

  constructor(config: ConfigService) {
    this.redis = new Redis({
      ...redisConnectionOptions(config, 'cache'),
      lazyConnect: true,
      maxRetriesPerRequest: 0,
      connectTimeout: 500,
      commandTimeout: 300,
      autoResendUnfulfilledCommands: false,
      retryStrategy: (attempt) => Math.min(attempt * 100, 1000),
    });
    this.redis.on('error', () => {});
  }

  async get(key: string): Promise<CachedResponse | null> {
    try {
      const raw = await this.redis.get(key);
      if (raw === null) return null;
      const value = JSON.parse(raw) as CachedResponse;
      return typeof value?.status === 'number' && typeof value.body === 'string'
        ? value
        : null;
    } catch (error) {
      this.warn(error);
      return null;
    }
  }

  async set(key: string, value: CachedResponse, ttlSeconds: number) {
    try {
      await this.redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
    } catch (error) {
      this.warn(error);
    }
  }

  private warn(error: unknown) {
    if (this.warned) return;
    this.warned = true;
    this.logger.warn(
      `HTTP cache unavailable, calling upstreams directly: ${error instanceof Error ? error.message : 'unknown error'}`,
    );
  }

  onModuleDestroy() {
    this.redis.disconnect();
  }
}

/** In-memory store for tests and for running without Redis. */
export class MemoryHttpCacheStore implements HttpCacheStore {
  readonly entries = new Map<
    string,
    { value: CachedResponse; expires: number }
  >();
  constructor(private readonly now: () => number = Date.now) {}
  async get(key: string) {
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (entry.expires <= this.now()) {
      this.entries.delete(key);
      return null;
    }
    return entry.value;
  }
  async set(key: string, value: CachedResponse, ttlSeconds: number) {
    this.entries.set(key, { value, expires: this.now() + ttlSeconds * 1000 });
  }
}
