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
import type { ErrorAnswer } from './contract';
import { RecordReplaced } from './public-route';
import { hasStakeAddress, withoutStakeAddresses } from './stake-address';

const METHODS = ['GET', 'HEAD', 'OPTIONS'];
const MAX_RETRY_AFTER_SECONDS = 60;
const SOURCE_RETRY_AFTER_SECONDS = 5;

export interface PublicApiHttpLimits {
  maxRequests: number;
  requestTimeoutMs: number;
}

function unavailable(res: Response, retryAfterSeconds: number) {
  res
    .status(503)
    .set({
      'Retry-After': String(retryAfterSeconds),
      'Cache-Control': 'no-store',
    })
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
    if (status >= 500)
      this.logger.error(
        'Request failed',
        error instanceof Error ? error.stack : error,
      );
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

/** Any site may read, nobody is signed in, and a full pod says so at once. */
export function configurePublicApi(
  app: INestApplication,
  { maxRequests, requestTimeoutMs }: PublicApiHttpLimits,
) {
  app.enableCors({
    origin: '*',
    methods: METHODS,
    credentials: false,
    exposedHeaders: ['Retry-After'],
  });
  app.useGlobalFilters(new PublicApiExceptionFilter());

  let active = 0;
  app.use((req: Request, res: Response, next: NextFunction) => {
    delete req.headers.cookie;
    delete req.headers.authorization;
    if (!METHODS.includes(req.method)) {
      res
        .status(405)
        .set('Allow', METHODS.join(', '))
        .json({
          statusCode: 405,
          message: 'Method not allowed',
        } satisfies ErrorAnswer);
      return;
    }
    if (namesStakeAddress(req.originalUrl)) {
      res.status(400).json({
        statusCode: 400,
        message: 'Stake addresses are not accepted',
      } satisfies ErrorAnswer);
      return;
    }
    // A busy pod is still a healthy one.
    if (req.path.startsWith('/healthz/')) {
      next();
      return;
    }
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
  });
}
