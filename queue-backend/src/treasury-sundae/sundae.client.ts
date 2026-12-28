import { ZodError } from 'zod';
import { UpstreamHttp } from '../budget-upstream/upstream-http';
import { upstreamFetch } from '../common/http/shared/http-client';
import {
  SUNDAE_QUERY,
  sundaeReadingSchema,
  type SundaeInstance,
} from './sundae-reading';

const SUNDAE_API = new URL('https://api.treasury.sundae.fi/graphql');
/** The whole answer was 0.7 MB on 28 December 2026. */
const MAX_BYTES = 8 * 1024 * 1024;

export class SundaeClient {
  private readonly http: UpstreamHttp;

  constructor(fetch: typeof globalThis.fetch = upstreamFetch('sundae')) {
    this.http = new UpstreamHttp(SUNDAE_API, 'sundae-treasury', fetch);
  }

  /** Every budget and project, or an error. Never part of an answer. */
  async read(): Promise<SundaeInstance[]> {
    try {
      return await this.http.query(
        SUNDAE_QUERY,
        sundaeReadingSchema,
        MAX_BYTES,
      );
    } catch (error) {
      if (!(error instanceof ZodError)) throw error;
      // One renamed field fails in every milestone, so the first says enough.
      const [first, ...rest] = error.issues;
      throw new Error(
        `Sundae's answer is incomplete or has another form: ${first.message} at ${first.path.join('.') || 'the top'}${rest.length ? `, and ${rest.length} more` : ''}`,
        { cause: error },
      );
    }
  }
}
