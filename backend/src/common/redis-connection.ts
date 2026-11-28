import { ConfigService } from '@nestjs/config';

/** Redis connection settings shared by BullMQ queues and request limiters. */
export const redisConnectionOptions = (config: ConfigService) => ({
  host: config.get<string>('REDIS_HOST') || 'localhost',
  port: Number(config.get('REDIS_PORT') || 6379),
  password: config.get<string>('REDIS_PASSWORD') || undefined,
});
