import { Inject, Module, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type Redis from 'ioredis';
import { limitsRedis } from '../common/fixed-window';
import { MCP_REDIS, McpLimiter } from './mcp-limiter';
import { McpController } from './mcp.controller';

@Module({
  controllers: [McpController],
  providers: [
    McpLimiter,
    { provide: MCP_REDIS, inject: [ConfigService], useFactory: limitsRedis },
  ],
})
export class McpModule implements OnModuleDestroy {
  constructor(@Inject(MCP_REDIS) private readonly redis: Redis) {}

  onModuleDestroy() {
    this.redis.disconnect();
  }
}
