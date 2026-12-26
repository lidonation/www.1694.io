import { All, Controller, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createMcpHandler } from '@modelcontextprotocol/server';
import type { Request as HttpRequest, Response as HttpResponse } from 'express';
import { siteOrigin } from '../common/site-origin';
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
@Controller('mcp')
export class McpController {
  private readonly handler = createMcpHandler(
    ({ requestInfo }) =>
      createMcpServer({
        apiUrl: new URL(requestInfo.url).origin,
        siteUrl: `${siteOrigin(this.config.get<string>('CARDANO_NETWORK'))}/en`,
      }),
    {
      // Clients older than 2026-07-28 are answered too, also without a session.
      legacy: 'stateless',
      // The list of tools never changes while the server runs, so there is
      // nothing to wait for on an open connection.
      maxSubscriptions: 0,
    },
  );

  constructor(private readonly config: ConfigService) {}

  @Post()
  async answer(@Req() req: HttpRequest, @Res() res: HttpResponse) {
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
