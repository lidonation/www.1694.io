import { HttpException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { z } from 'zod';
import { ProviderDeferred, retryAfter } from '../blockfrost/request-budget';

export const PAGE_LIMIT = 100;
export const EKKLESIA_URL = 'https://intersect.ekklesia.vote/api/v0';
export const MODULE_URL = 'https://hydra-voting.intersectmbo.org/api/v0';

/** Persist entries only together with the corresponding validated page/resource. */
export type UpstreamCache = Readonly<
  Record<string, { readonly etag: string; readonly data: unknown }>
>;

export interface UpstreamRead<T> {
  status: 'updated' | 'unchanged';
  data: T;
  /** Complete replacement cache for this logical read, not for other routes. */
  cache: UpstreamCache;
}

export interface EkklesiaPacing {
  acquire(): Promise<void>;
  defer(delayMs: number): Promise<void>;
}

export function upstreamBase(
  config: ConfigService,
  key: string,
  fallback: string,
): URL {
  const url = new URL(config.get<string>(key) || fallback);
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error(`Invalid ${key}`);
  }
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/`;
  return url;
}

export function routeKey(value: string, name: string): string {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(value)) {
    throw new TypeError(`Invalid ${name}`);
  }
  return value;
}

const entityTag = /^(?:W\/)?"[\x21\x23-\x7e\x80-\xff]*"$/;

// Node 26 exposes the original token to the JSON reviver. Preserve large integer
// tokens as decimal strings, keeping safe numbers and other raw fields as-is.
function parseJson(text: string): unknown {
  return JSON.parse(
    text,
    (_key, value: unknown, context?: { source: string }) => {
      if (typeof value !== 'number') return value;
      if (Number.isSafeInteger(value)) {
        // A non-integral token can round to a safe integer before validation.
        if (context && !/^-?\d+(?:\.0+)?$/.test(context.source)) {
          throw new Error('Unsupported upstream numeric representation');
        }
        return value;
      }
      if (context && /^-?\d+$/.test(context.source)) return context.source;
      if (!Number.isFinite(value) || Number.isInteger(value)) {
        throw new Error('Unsupported upstream numeric representation');
      }
      return value;
    },
  );
}

export class UpstreamHttp {
  constructor(
    private readonly base: URL,
    private readonly scope:
      'ekklesia' | 'intersect-proposal-module' | 'sundae-treasury',
    private readonly fetch: typeof globalThis.fetch,
    private readonly pacing?: EkklesiaPacing,
  ) {}

  async read<T>(
    path: string,
    schema: z.ZodType<T>,
    cache?: UpstreamCache,
  ): Promise<UpstreamRead<T>> {
    const url = new URL(path, this.base).href;
    const entry = cache?.[url];
    const previous =
      entry && entityTag.test(entry.etag)
        ? schema.safeParse(entry.data)
        : undefined;
    const conditional = previous?.success ? entry : undefined;
    let response = await this.request(
      url,
      conditional && { headers: { 'If-None-Match': conditional.etag } },
    );
    if (response.status === 304 && previous?.success) {
      return {
        status: 'unchanged',
        data: previous.data,
        cache: { [url]: { etag: conditional.etag, data: previous.data } },
      };
    }
    if (response.status === 304) response = await this.request(url);
    if (!response.ok) {
      this.discard(response);
      if (response.status === 304)
        throw new Error(`${this.scope} returned 304 without a cached response`);
      throw this.failure(response.status, response.headers);
    }
    const text = await response.text().catch(() => {
      throw this.failure(503);
    });
    const data = schema.parse(parseJson(text));
    const etag = response.headers.get('etag');
    return {
      status: 'updated',
      data,
      cache: etag && entityTag.test(etag) ? { [url]: { etag, data } } : {},
    };
  }

  /** Posts one GraphQL query. The answer is refused once it passes `maxBytes`. */
  async query<T>(
    query: string,
    schema: z.ZodType<T>,
    maxBytes: number,
  ): Promise<T> {
    const response = await this.request(this.base.href, {
      method: 'POST',
      body: JSON.stringify({ query }),
      headers: { 'Content-Type': 'application/json' },
    });
    if (!response.ok) {
      this.discard(response);
      throw this.failure(response.status, response.headers);
    }
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for await (const chunk of response.body ?? []) {
        size += chunk.byteLength;
        if (size > maxBytes) break;
        chunks.push(chunk);
      }
    } catch {
      throw this.failure(503);
    }
    if (size > maxBytes)
      throw new Error(`${this.scope} answered with over ${maxBytes} bytes`);
    return schema.parse(parseJson(Buffer.concat(chunks).toString('utf8')));
  }

  private async request(
    url: string,
    init: Pick<RequestInit, 'method' | 'body'> & {
      headers?: Record<string, string>;
    } = {},
  ): Promise<Response> {
    await this.pacing?.acquire();
    let response: Response;
    try {
      response = await this.fetch(url, {
        ...init,
        headers: {
          Accept: 'application/json',
          'User-Agent': '1694.io budget sync',
          ...init.headers,
        },
        // Node's default mode adds Cache-Control: no-cache to conditional
        // requests, which makes the Ekklesia server ignore If-None-Match.
        cache: 'no-cache',
        redirect: 'manual',
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw this.failure(503);
    }
    if (
      response.status === 429 ||
      response.headers.get('ratelimit-remaining')?.trim() === '0'
    ) {
      this.discard(response);
      const now = Date.now();
      const at = this.throttleAt(response.headers, now);
      const deferred = new ProviderDeferred(this.scope, 'throttle', at, 429);
      await this.pacing?.defer(at - now).catch((cause: unknown) => {
        throw Object.assign(deferred, { cause });
      });
      throw deferred;
    }
    return response;
  }

  private discard(response: Response): void {
    void response.body?.cancel().catch(() => undefined);
  }

  private throttleAt(headers: Headers, now: number): number {
    const deadlines = [
      retryAfter(headers.get('retry-after'), now),
      retryAfter(headers.get('ratelimit-reset'), now),
    ].filter((at) => at > now);
    return deadlines.length ? Math.max(...deadlines) : now + 60_000;
  }

  private failure(status: number, headers = new Headers()): Error {
    if (
      status < 400 ||
      (status < 500 && ![401, 402, 403, 418].includes(status))
    ) {
      return new HttpException(`${this.scope} request rejected`, status);
    }
    const reason =
      status === 402
        ? 'quota'
        : [401, 403, 418].includes(status)
          ? 'authentication'
          : 'transient';
    const delay =
      reason === 'quota'
        ? 86_400_000
        : reason === 'authentication'
          ? 3_600_000
          : 60_000;
    const now = Date.now();
    return new ProviderDeferred(
      this.scope,
      reason,
      Math.max(now + delay, retryAfter(headers.get('retry-after'), now) ?? 0),
      status,
    );
  }
}

export async function collectPages<T>(
  read: (
    page: number,
  ) => Promise<
    UpstreamRead<{ data: T[]; page: number; next: boolean; total?: number }>
  >,
  key: (item: T) => string,
): Promise<UpstreamRead<T[]>> {
  const cache: Record<string, UpstreamCache[string]> = {};
  const items = new Map<string, T>();
  let status: UpstreamRead<T[]>['status'] = 'unchanged';
  let total: number | undefined;
  // Fail the whole snapshot if a provider keeps advertising another page.
  const maxPages = 1_000;
  for (let page = 1; page <= maxPages; page++) {
    const result = await read(page);
    const { data, page: actualPage, next, total: actualTotal } = result.data;
    if (page === 1) total = actualTotal;
    if (
      actualPage !== page ||
      actualTotal !== total ||
      (next && !data.length)
    ) {
      throw new Error('Inconsistent upstream pagination');
    }
    for (const item of data) {
      const id = key(item);
      if (items.has(id))
        throw new Error('Duplicate upstream record across pages');
      items.set(id, item);
    }
    if (result.status === 'updated') status = 'updated';
    Object.assign(cache, result.cache);
    if (!next) {
      if (total !== undefined && items.size !== total)
        throw new Error('Incomplete upstream pagination');
      return { status, data: [...items.values()], cache };
    }
  }
  throw new Error(`Upstream page limit exceeded (${maxPages})`);
}
