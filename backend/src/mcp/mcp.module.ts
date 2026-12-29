import { Inject, Module, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type Redis from 'ioredis';
import { limitsRedis } from '../common/fixed-window';
import { MCP_LIMITER, MCP_REDIS, mcpLimiter } from './mcp-limiter';
import { McpController } from './mcp.controller';

@Module({
  controllers: [McpController],
  providers: [
    { provide: MCP_REDIS, inject: [ConfigService], useFactory: limitsRedis },
    {
      provide: MCP_LIMITER,
      inject: [MCP_REDIS, ConfigService],
      useFactory: mcpLimiter,
    },
  ],
})
export class McpModule implements OnModuleDestroy {
  constructor(@Inject(MCP_REDIS) private readonly redis: Redis) {}

  onModuleDestroy() {
    this.redis.disconnect();
  }
}
