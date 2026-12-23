import type { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { redisConnection } from './redis-connection';

/** A client that connects on first use and fails a command at once when Redis is away. */
export const failFastRedis = (
  config: ConfigService,
  purpose?: Parameters<typeof redisConnection>[1],
) =>
  new Redis({
    ...redisConnection(config, purpose),
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    // Each command reports its own failure.
  }).on('error', () => undefined);
