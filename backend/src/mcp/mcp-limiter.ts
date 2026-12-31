import type { ConfigService } from '@nestjs/config';
import type Redis from 'ioredis';
import { ClientLimiter } from '../common/client-limiter';
import {
  MCP_REQUESTS_PER_WINDOW,
  MCP_WINDOW_MS,
} from './agent-tools/mcp-limits';

export const MCP_REDIS = Symbol('MCP_REDIS');
export const MCP_LIMITER = Symbol('MCP_LIMITER');

export const mcpLimiter = (redis: Redis, config: ConfigService) =>
  new ClientLimiter(redis, {
    prefix: 'mcp',
    windows: [
      {
        name: 'rate',
        requests: MCP_REQUESTS_PER_WINDOW,
        seconds: MCP_WINDOW_MS / 1000,
      },
    ],
    secret: config.getOrThrow<string>('JWT_SECRET'),
    trustedProxies: config.get<string>('MCP_TRUSTED_PROXIES'),
  });
