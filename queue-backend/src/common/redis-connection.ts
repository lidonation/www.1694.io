import type { ConfigService } from '@nestjs/config';

/**
 * Same database layout as the backend (backend/src/common/redis-connection.ts):
 * queue 0 for BullMQ (shared, so both apps must agree), cache 1, limits 2.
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

export const redisConnection = (
  config: ConfigService,
  purpose: RedisPurpose = 'queue',
) => ({
  host: config.get<string>('REDIS_HOST') || 'localhost',
  port: config.get<number>('REDIS_PORT') || 6379,
  password: config.get<string>('REDIS_PASSWORD'),
  db: redisDb(config, purpose),
});

/** The backend's name for the same helper, so shared http code reads the same. */
export const redisConnectionOptions = redisConnection;
