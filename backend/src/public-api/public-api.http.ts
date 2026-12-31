import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  type INestApplication,
  Logger,
} from '@nestjs/common';
import { isAxiosError } from 'axios';
import type { NextFunction, Request, Response } from 'express';
import { GatewayGovernanceUnavailable } from 'src/action-surveys/shared/gateway-governance';
import { ProviderDeferred } from 'src/blockfrost/request-budget';
import { OutboundBusyError } from 'src/common/http/shared/outbound-gate';
import type { ClientLimiter, ClientUse } from 'src/common/client-limiter';
import { placeOf } from 'src/common/error-place';
import type { ErrorAnswer } from './contract';
import { rateLimitHeaders } from './limiter';
import { RecordReplaced } from './public-route';
import { hasStakeAddress, withoutStakeAddresses } from './stake-address';
import type { PublicApiUsage } from './usage';

const METHODS = ['GET', 'HEAD', 'OPTIONS'];
const MAX_RETRY_AFTER_SECONDS = 60;
const SOURCE_RETRY_AFTER_SECONDS = 5;

export interface PublicApiHttpOptions {
  maxRequests: number;
  requestTimeoutMs: number;
  /** The live off switch. */
  isOn: () => Promise<boolean>;
  limiter: Pick<ClientLimiter, 'count'>;
  usage: Pick<PublicApiUsage, 'record'>;
}

function unavailable(res: Response, retryAfterSeconds: number) {
  res
    .status(503)
    .set('Retry-After', String(retryAfterSeconds))
    .json({
      statusCode: 503,
      message: 'The API is busy or a source is unavailable. Try again later.',
    } satisfies ErrorAnswer);
}

/**
 * Anywhere in the path or the query, percent-encoded or not. Decoded by hand: one
 * broken escape must not hide the rest. An address is plain ASCII.
 */
const namesStakeAddress = (url: string) =>
  hasStakeAddress(
    url.replace(/%[0-9a-f]{2}/gi, (escape) =>
      String.fromCharCode(parseInt(escape.slice(1), 16)),
    ),
  );

/** A full pool, a stopped query or a lost connection, rather than a wrong query. */
function databaseUnavailable(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const { code = '' } = error as { code?: string };
  return (
    /^(08|53|57|ECONN|ETIMEDOUT|EPIPE|EHOSTUNREACH|ENOTFOUND|EAI_AGAIN)/.test(
      code,
    ) ||
    /^(timeout exceeded when trying to connect|Connection terminated)/.test(
      error.message,
    )
  );
}

/** An upstream that gave no answer, however its client reports that. */
function sourceUnavailable(error: unknown): boolean {
  if (error instanceof HttpException)
    return [502, 503, 504].includes(error.getStatus());
  // 400 and 404 are answers: the route that asked must handle them.
  if (error instanceof GatewayGovernanceUnavailable)
    return error.status !== 400 && error.status !== 404;
  if (isAxiosError(error)) {
    const status = error.response?.status;
    return status === undefined || status === 429 || status >= 500;
  }
  return (
    error instanceof Error &&
    (error.name === 'TimeoutError' ||
      (error instanceof TypeError && error.message === 'fetch failed'))
  );
}

/** Seconds until a retry makes sense, or null when the error is not about load. */
function retryAfter(error: unknown): number | null {
  // Checked by type: this error can carry the gateway's own 401 or 429.
  if (error instanceof ProviderDeferred) {
    // Its minute is meant for jobs; a refused gateway slot frees up in seconds.
    if (error.reason === 'transient') return SOURCE_RETRY_AFTER_SECONDS;
    const seconds = Math.ceil((error.retryAt - Date.now()) / 1000);
    return Math.min(Math.max(seconds, 1), MAX_RETRY_AFTER_SECONDS);
  }
  if (error instanceof OutboundBusyError || databaseUnavailable(error))
    return 1;
  return sourceUnavailable(error) ? SOURCE_RETRY_AFTER_SECONDS : null;
}

@Catch()
export class PublicApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('PublicApi');

  catch(error: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    // The time limit already answered this request.
    if (res.headersSent) return;
    const seconds = retryAfter(error);
    if (seconds !== null) {
      unavailable(res, seconds);
      return;
    }
    const status = error instanceof HttpException ? error.getStatus() : 500;
    if (status >= 500) this.logger.error(`Request failed: ${placeOf(error)}`);
    if (!(error instanceof HttpException) || status >= 500) {
      res.status(status).json({
        statusCode: status,
        message: 'Internal server error',
      } satisfies ErrorAnswer);
      return;
    }
    if (error instanceof RecordReplaced) res.location(error.location);
    const { issues } = error.getResponse() as Partial<ErrorAnswer>;
    res.status(status).json(
      withoutStakeAddresses({
        statusCode: status,
        message: error.message,
        ...(issues && { issues }),
      } satisfies ErrorAnswer),
    );
  }
}

const refuse = (res: Response, statusCode: number, message: string) =>
  res.status(statusCode).json({ statusCode, message } satisfies ErrorAnswer);

/** Any site may read, nobody is signed in, and a full pod says so at once. */
export function configurePublicApi(
  app: INestApplication,
  { maxRequests, requestTimeoutMs, isOn, limiter, usage }: PublicApiHttpOptions,
) {
  app.enableCors({
    origin: '*',
    methods: METHODS,
    credentials: false,
    exposedHeaders: ['ETag', 'RateLimit', 'RateLimit-Policy', 'Retry-After'],
    // `If-None-Match` needs a preflight; a browser keeps the answer this long.
    maxAge: 24 * 60 * 60,
  });
  app.useGlobalFilters(new PublicApiExceptionFilter());

  const logger = new Logger('PublicApi');
  /** So an outage of the limit is logged once, not for every request. */
  let limitFailed = false;
  let active = 0;

  /** Whether the client may go on. If not, it has its answer. */
  async function withinLimit(req: Request, res: Response): Promise<boolean> {
    let use: ClientUse;
    try {
      use = await limiter.count(req);
      limitFailed = false;
    } catch (error) {
      if (!limitFailed)
        logger.warn(
          `/v1 answers 503, its limit cannot be read: ${placeOf(error).split('\n')[0]}`,
        );
      limitFailed = true;
      // Without the limit one client could take the API from everyone else.
      if (!res.headersSent) unavailable(res, SOURCE_RETRY_AFTER_SECONDS);
      return false;
    }
    if (res.headersSent) return false;
    res.set(rateLimitHeaders(use.windows));
    if (use.wait === 0) return true;
    res.set('Retry-After', String(use.wait));
    refuse(res, 429, `Too many requests. Try again in ${use.wait} seconds.`);
    return false;
  }

  async function admit(req: Request, res: Response, next: NextFunction) {
    if (!(await isOn())) {
      refuse(res, 404, 'The public API is switched off');
      return;
    }
    if (!(await withinLimit(req, res))) return;
    if (!METHODS.includes(req.method)) {
      refuse(res.set('Allow', METHODS.join(', ')), 405, 'Method not allowed');
      return;
    }
    if (namesStakeAddress(req.originalUrl)) {
      refuse(res, 400, 'Stake addresses are not accepted');
      return;
    }
    // The client left while it was counted: `close` will not come again.
    if (res.closed) return;
    if (active >= maxRequests) {
      unavailable(res, 1);
      return;
    }
    active++;
    const timer = setTimeout(() => {
      if (res.headersSent) res.destroy();
      else unavailable(res, SOURCE_RETRY_AFTER_SECONDS);
    }, requestTimeoutMs);
    res.once('close', () => {
      clearTimeout(timer);
      active--;
    });
    next();
  }

  app.use((req: Request, res: Response, next: NextFunction) => {
    delete req.headers.cookie;
    delete req.headers.authorization;
    // Only the cluster reaches these. A busy pod is still a healthy one.
    if (/^\/(healthz\/|metrics$)/.test(req.path)) {
      next();
      return;
    }
    const started = performance.now();
    const { path } = req;
    res.once('close', () =>
      usage.record(
        path,
        res.writableFinished ? String(res.statusCode) : 'aborted',
        performance.now() - started,
      ),
    );
    // Cloudflare keeps an error for minutes unless it is told not to. A good
    // answer replaces this with its own time.
    res.set('Cache-Control', 'no-store');
    admit(req, res, next).catch(next);
  });
}
