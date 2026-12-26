import type { ConfigService } from '@nestjs/config';

/**
 * One Redis service, split by logical database so each use can be inspected,
 * flushed and sized on its own:
 *   queue  (db 0) BullMQ jobs and locks; shared by backend and queue-backend
 *   cache  (db 1) HTTP response cache, chain cache, handle lookups and index
 *   limits (db 2) request limiters, the handle provider queue and MCP counts
 * The server runs `noeviction`, so everything outside `queue` must set a TTL.
 */
export type RedisPurpose = 'queue' | 'cache' | 'limits';

const defaultDb: Record<RedisPurpose, number> = {
  queue: 0,
  cache: 1,
  limits: 2,
};
const dbEnv: Record<RedisPurpose, string> = {
  queue: 'REDIS_DB_QUEUE',
  cache: 'REDIS_DB_CACHE',
  limits: 'REDIS_DB_LIMITS',
};

export const redisDb = (config: ConfigService, purpose: RedisPurpose) => {
  const raw = config.get<string | number>(dbEnv[purpose]);
  if (raw === undefined || raw === '') return defaultDb[purpose];
  const db = Number(raw);
  if (!Number.isSafeInteger(db) || db < 0 || db > 15)
    throw new Error(`${dbEnv[purpose]} must be a Redis database from 0 to 15`);
  return db;
};

/** Redis connection settings for one purpose (BullMQ, caches, limiters). */
export const redisConnectionOptions = (
  config: ConfigService,
  purpose: RedisPurpose = 'queue',
) => ({
  host: config.get<string>('REDIS_HOST') || 'localhost',
  port: Number(config.get('REDIS_PORT') || 6379),
  password: config.get<string>('REDIS_PASSWORD') || undefined,
  db: redisDb(config, purpose),
});

/** queue-backend's name for the same helper. */
export const redisConnection = redisConnectionOptions;
