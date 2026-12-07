import type { ConfigService } from '@nestjs/config';

export const redisConnection = (config: ConfigService) => ({
  host: config.get<string>('REDIS_HOST') || 'localhost',
  port: config.get<number>('REDIS_PORT') || 6379,
  password: config.get<string>('REDIS_PASSWORD'),
});
