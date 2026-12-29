import {
  All,
  Controller,
  Inject,
  Logger,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createMcpHandler } from '@modelcontextprotocol/server';
import type { Request as HttpRequest, Response as HttpResponse } from 'express';
import type Redis from 'ioredis';
import type { ClientLimiter } from '../common/client-limiter';
import { siteOrigin } from '../common/site-origin';
import { RequireRuntimeSetting } from '../runtime-config/runtime-setting.guard';
import { recordMcpCall } from '../upkeep/shared/mcp/mcp-usage';
import { MCP_LIMITER, MCP_REDIS } from './mcp-limiter';
import { createMcpServer } from './mcp-server';

/** All the server gets to see: never a cookie or an authorization header. */
const FORWARDED_HEADERS = [
  'accept',
  'content-type',
  'mcp-method',
  'mcp-name',
  'mcp-protocol-version',
] as const;

const refuse = (
  res: HttpResponse,
  status: number,
  code: number,
  message: string,
) =>
  res
    .status(status)
    .json({ jsonrpc: '2.0', id: null, error: { code, message } });

/**
 * The public tools for AI agents over MCP. No sessions, so any pod can answer.
 * `configureSessionSecurity` checks the `Origin`.
 */
@RequireRuntimeSetting('mcp-server')
@Controller('mcp')
export class McpController {
  private readonly logger = new Logger(McpController.name);
  /** So an outage of the limit is logged once, not for every request. */
  private limitFailed = false;
  private readonly handler = createMcpHandler(
    ({ requestInfo }) =>
      createMcpServer({
        apiUrl: new URL(requestInfo.url).origin,
        siteUrl: `${siteOrigin(this.config.get<string>('CARDANO_NETWORK'))}/en`,
        // The answer does not wait for the count, or fail with it.
        onCall: (call) =>
          void recordMcpCall(this.redis, call).catch(() => undefined),
      }),
    {
      // Clients older than 2026-07-28 are answered too, also without a session.
      legacy: 'stateless',
      // The list of tools never changes while the server runs, so there is
      // nothing to wait for on an open connection.
      maxSubscriptions: 0,
    },
  );

  constructor(
    private readonly config: ConfigService,
    @Inject(MCP_LIMITER) private readonly limiter: ClientLimiter,
    @Inject(MCP_REDIS) private readonly redis: Redis,
  ) {}

  @Post()
  async answer(@Req() req: HttpRequest, @Res() res: HttpResponse) {
    let wait: number;
    try {
      ({ wait } = await this.limiter.count(req));
      this.limitFailed = false;
    } catch (error) {
      if (!this.limitFailed)
        this.logger.warn(
          `/mcp answers 503, its limit cannot be read: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
      this.limitFailed = true;
      // Without the limit one client could slow the site down for everyone.
      refuse(
        res.set('Retry-After', '10'),
        503,
        -32000,
        'The tools are not available right now. Try again in 10 seconds.',
      );
      return;
    }
    if (wait > 0) {
      refuse(
        res.set('Retry-After', String(wait)),
        429,
        -32000,
        `Too many requests. Try again in ${wait} seconds.`,
      );
      return;
    }
    const body = typeof req.body === 'string' ? req.body : '';
    // One old version allows many calls in one request, which would get around
    // any limit on requests.
    if (/^\s*\[/.test(body)) {
      refuse(res, 400, -32600, 'Send one message per request.');
      return;
    }
    const closed = new AbortController();
    res.on('close', () => closed.abort());
    const headers = new Headers();
    for (const name of FORWARDED_HEADERS) {
      const value = req.headers[name];
      if (typeof value === 'string') headers.set(name, value);
    }
    const answer = await this.handler.fetch(
      // This address is also where the tools read: this same process.
      new Request(`http://127.0.0.1:${req.socket.localPort}/mcp`, {
        method: 'POST',
        headers,
        body,
        signal: closed.signal,
      }),
    );
    const content = Buffer.from(await answer.arrayBuffer());
    if (res.destroyed) return;
    res.status(answer.status).set(Object.fromEntries(answer.headers));
    res.end(content);
  }

  /** `GET` and `DELETE` belong to sessions, which this server does not have. */
  @All()
  notAllowed(@Res() res: HttpResponse) {
    refuse(res.set('Allow', 'POST'), 405, -32000, 'Method not allowed.');
  }
}
