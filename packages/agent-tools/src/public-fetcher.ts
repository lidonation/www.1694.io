import type { z } from 'zod';
import { ToolError, type ToolErrorCode } from './tool-error';

export type Query = Record<string, string | number | boolean | undefined>;

/** The only way a tool reads: anonymous GET requests to the 1694.io API. */
export type PublicFetcher = {
  /**
   * `path` is a list of segments, encoded here. `response` names the fields the
   * tool needs; anything else in the answer is dropped.
   */
  get<Schema extends z.ZodType>(
    path: readonly string[],
    response: Schema,
    query?: Query,
  ): Promise<z.output<Schema>>;
};

export type PublicFetcherOptions = {
  /** Absolute address of the API. */
  apiUrl: string;
  /** The call's own signal: aborting it aborts the request. */
  signal?: AbortSignal;
  timeoutMs?: number;
  fetch?: typeof globalThis.fetch;
};

/**
 * Joins encoded segments to a base address, so a value never changes the
 * route. `refusal` says whose fault a segment that cannot be used is.
 */
export function joinUrl(
  base: string,
  path: readonly string[],
  refusal: ToolErrorCode = 'invalid_input',
): string {
  // Half of a character pair cannot be encoded.
  if (path.some((part) => /^\.{0,2}$|\p{Surrogate}/u.test(part)))
    throw new ToolError(refusal);
  return [base.replace(/\/+$/, ''), ...path.map(encodeURIComponent)].join('/');
}

function retryAfterSeconds(response: Response): number | undefined {
  const header = response.headers.get('retry-after')?.trim();
  if (!header) return undefined;
  const seconds = /^\d+$/.test(header)
    ? Number(header)
    : Math.ceil((Date.parse(header) - Date.now()) / 1000);
  return Number.isSafeInteger(seconds) && seconds > 0 ? seconds : undefined;
}

function failure(response: Response): ToolError {
  if (response.status === 404) return new ToolError('not_found');
  if (response.status === 400) return new ToolError('invalid_input');
  return new ToolError('unavailable', retryAfterSeconds(response));
}

export function createPublicFetcher({
  apiUrl,
  signal,
  timeoutMs = 8000,
  fetch = globalThis.fetch,
}: PublicFetcherOptions): PublicFetcher {
  return {
    async get(path, response, query = {}) {
      const url = new URL(joinUrl(apiUrl, path));
      for (const [key, value] of Object.entries(query))
        if (value !== undefined) url.searchParams.set(key, String(value));
      const timeout = AbortSignal.timeout(timeoutMs);
      let text: string;
      try {
        const answer = await fetch(url, {
          method: 'GET',
          cache: 'no-store',
          // Some routes return private data to their owner: never sign in.
          credentials: 'omit',
          redirect: 'error',
          headers: { Accept: 'application/json' },
          signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        });
        if (!answer.ok) throw failure(answer);
        text = await answer.text();
      } catch (error) {
        signal?.throwIfAborted();
        if (error instanceof ToolError) throw error;
        throw new ToolError(timeout.aborted ? 'timeout' : 'unavailable');
      }
      try {
        return response.parse(JSON.parse(text));
      } catch {
        throw new ToolError('malformed_response');
      }
    },
  };
}
