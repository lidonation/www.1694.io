import { HttpException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export type DeferralReason =
  | 'quota'
  | 'throttle'
  | 'authentication'
  | 'transient'
  | 'budget'
  | 'configuration'
  | 'busy';
export class ProviderDeferred extends HttpException {
  constructor(
    readonly scope: string,
    readonly reason: DeferralReason,
    readonly retryAt: number,
    status = 503,
  ) {
    super(
      { message: `Cardano request deferred: ${reason}`, reason, retryAt },
      status,
    );
  }
}
export function retryAfter(value: unknown, now: number): number | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') return undefined;
  const text = String(value).trim();
  if (/^\d+(\.\d+)?$/.test(text)) {
    const at = now + Number(text) * 1000;
    return Number.isSafeInteger(Math.ceil(at)) ? Math.ceil(at) : undefined;
  }
  if (!/[a-z]/i.test(text)) return undefined;
  const at = Date.parse(text);
  return Number.isFinite(at) && at > now ? at : undefined;
}

// Kept identical in both independently-built Nest packages; parity is regression-tested.
// The private Cardano gateway enforces provider limits at the point of dispatch,
// so the application does not count, cap or persist gateway requests. Only the
// explicit zero kill switches remain: CARDANO_DAILY_LIMIT=0 stops all chain reads
// and CARDANO_BATCH_DAILY_LIMIT=0 stops background (batch) reads.
@Injectable()
export class RequestBudget {
  private readonly enabled: boolean;
  private readonly batchEnabled: boolean;
  constructor(private readonly config: ConfigService) {
    const daily = this.integer('CARDANO_DAILY_LIMIT', 0, 80000);
    this.enabled = daily > 0;
    this.batchEnabled = this.integer('CARDANO_BATCH_DAILY_LIMIT', 0, daily) > 0;
  }
  private integer(key: string, fallback: number, max: number): number {
    const raw = String(this.config.get(key) ?? fallback);
    if (!/^\d+$/.test(raw) || Number(raw) > max)
      throw new Error(`Invalid ${key}`);
    return Number(raw);
  }
  /** Queue deferral context; not a provider attribution. */
  scope(): string {
    const scope =
      this.config.get<string>('CARDANO_QUOTA_PRIMARY_SCOPE') || 'shared';
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(scope))
      throw new Error('Invalid Cardano quota scope');
    return scope;
  }
  acquire(scope: string, batch: boolean): Promise<void> {
    if (!this.enabled || (batch && !this.batchEnabled))
      return Promise.reject(
        new ProviderDeferred(scope, 'configuration', Date.now() + 3600000),
      );
    return Promise.resolve();
  }
  failure(scope: string, error: any): Promise<Error> {
    return Promise.resolve(this.classify(scope, error));
  }
  private classify(scope: string, error: any): Error {
    const status = error?.response?.status || error?.status || 503;
    if (status === 404)
      return new HttpException('Cardano record not found', 404);
    if (
      status >= 400 &&
      status < 500 &&
      ![401, 402, 403, 418, 429].includes(status)
    )
      return new HttpException('Cardano request rejected', status);
    const reason: DeferralReason =
      status === 402
        ? 'quota'
        : status === 429
          ? 'throttle'
          : [401, 403, 418].includes(status)
            ? 'authentication'
            : 'transient';
    const delay =
      reason === 'quota'
        ? 86400000
        : reason === 'authentication'
          ? 3600000
          : 60000;
    const at = Math.max(
      Date.now() + delay,
      retryAfter(error?.response?.headers?.['retry-after'], Date.now()) || 0,
    );
    // Defer this caller/job, not all unrelated db-sync or cache reads. The
    // gateway enforces provider limits; we cannot tell which upstream answered.
    return new ProviderDeferred(scope, reason, at, status);
  }
}
