import { createHmac } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import type Redis from 'ioredis';
import { countInWindow } from '../common/fixed-window';
import {
  disputeClient,
  disputeClientBucket,
} from '../entity-disputes/dispute-client';
import {
  MCP_REQUESTS_PER_WINDOW,
  MCP_WINDOW_MS,
} from './agent-tools/mcp-limits';

export const MCP_REDIS = Symbol('MCP_REDIS');

/** One limit per client address, shared by every pod. */
@Injectable()
export class McpLimiter {
  constructor(
    @Inject(MCP_REDIS) private readonly redis: Redis,
    private readonly config: ConfigService,
  ) {}

  /**
   * Seconds until the client may try again, or 0 when this request may go on.
   * Rejects when that cannot be told. The address is only kept as a keyed hash,
   * until the window ends.
   */
  async wait(req: Request): Promise<number> {
    const client = disputeClientBucket(
      disputeClient(req, this.config.get<string>('MCP_TRUSTED_PROXIES')),
    );
    const key = createHmac('sha256', this.config.getOrThrow('JWT_SECRET'))
      .update(`mcp:${client}`)
      .digest('hex');
    const { count, secondsLeft } = await countInWindow(
      this.redis,
      `mcp:rate:${key}`,
      MCP_WINDOW_MS,
    );
    return count > MCP_REQUESTS_PER_WINDOW ? secondsLeft : 0;
  }
}
