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

const sizeOf = (key: string, value: CachedResponse) =>
  // Two bytes a character: the most V8 uses for a string.
  2 * (key.length + value.body.length + JSON.stringify(value.headers).length);

/**
 * In-memory store for tests and for running without Redis. `maxBytes` limits its
 * size: the least recently used answers go first.
 */
export class MemoryHttpCacheStore implements HttpCacheStore {
  readonly entries = new Map<
    string,
    { value: CachedResponse; expires: number; size: number }
  >();
  bytes = 0;
  constructor(
    private readonly now: () => number = Date.now,
    readonly maxBytes = Infinity,
  ) {}
  async get(key: string) {
    const entry = this.entries.get(key);
    if (!entry) return null;
    this.remove(key);
    if (entry.expires <= this.now()) return null;
    // Back at the end: the order of a Map is the order of use.
    this.add(key, entry);
    return entry.value;
  }
  async set(key: string, value: CachedResponse, ttlSeconds: number) {
    this.remove(key);
    const size = sizeOf(key, value);
    if (size > this.maxBytes) return;
    this.add(key, { value, expires: this.now() + ttlSeconds * 1000, size });
    for (const oldest of this.entries.keys()) {
      if (this.bytes <= this.maxBytes) break;
      this.remove(oldest);
    }
  }
  private add(
    key: string,
    entry: { value: CachedResponse; expires: number; size: number },
  ) {
    this.entries.set(key, entry);
    this.bytes += entry.size;
  }
  private remove(key: string) {
    this.bytes -= this.entries.get(key)?.size ?? 0;
    this.entries.delete(key);
  }
}
