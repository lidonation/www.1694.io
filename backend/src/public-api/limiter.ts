import type { ConfigService } from '@nestjs/config';
import type Redis from 'ioredis';
import { ClientLimiter, type ClientUse } from '../common/client-limiter';
import { PUBLIC_API_LIMITS } from './shared/limits';

export const PUBLIC_API_REDIS = Symbol('PUBLIC_API_REDIS');
export const PUBLIC_API_LIMITER = Symbol('PUBLIC_API_LIMITER');

export const publicApiLimiter = (redis: Redis, config: ConfigService) =>
  new ClientLimiter(redis, {
    prefix: 'v1',
    windows: PUBLIC_API_LIMITS,
    secret: config.getOrThrow<string>('PUBLIC_API_CLIENT_KEY'),
    trustedProxies: config.get<string>('PUBLIC_API_TRUSTED_PROXIES'),
  });

/** The limits, as `draft-ietf-httpapi-ratelimit-headers` writes them. */
const RATE_LIMIT_POLICY = PUBLIC_API_LIMITS.map(
  ({ name, requests, seconds }) => `"${name}";q=${requests};w=${seconds}`,
).join(', ');

export const rateLimitHeaders = (windows: ClientUse['windows']) => ({
  'RateLimit-Policy': RATE_LIMIT_POLICY,
  RateLimit: windows
    .map(
      ({ name, left, secondsLeft }) => `"${name}";r=${left};t=${secondsLeft}`,
    )
    .join(', '),
});
