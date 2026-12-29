import { Injectable } from '@nestjs/common';
import { ProviderDeferred, RequestBudget } from '../blockfrost/request-budget';

/** The provider takes 5 requests a second from everything on Mainnet, so this leaves room for the site. */
const INTERVAL_MS = 334;
const TRIES = 3;
const LONGEST_WAIT_MS = 5 * 60_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const isThrottle = (error: unknown): error is ProviderDeferred =>
  error instanceof ProviderDeferred && error.reason === 'throttle';

/** Spaces out the requests of the treasury jobs, and stops them all while the provider is throttling. */
@Injectable()
export class PacedBudget extends RequestBudget {
  private next = 0;
  private resumeAt = 0;

  override async acquire(scope: string, batch: boolean): Promise<void> {
    await super.acquire(scope, batch);
    do {
      const at = Math.max(Date.now(), this.next, this.resumeAt);
      this.next = at + INTERVAL_MS;
      await sleep(at - Date.now());
    } while (Date.now() < this.resumeAt);
  }

  override async failure(scope: string, error: unknown): Promise<Error> {
    const failure = await super.failure(scope, error);
    if (isThrottle(failure) && canWait(failure))
      this.resumeAt = Math.max(this.resumeAt, failure.retryAt);
    return failure;
  }
}

const canWait = ({ retryAt }: ProviderDeferred) =>
  retryAt - Date.now() <= LONGEST_WAIT_MS;

/** The same reads, asked again when throttled. The budget holds each new try until the provider takes more. */
export function waitOutThrottling<T extends object>(chain: T): T {
  return new Proxy(chain, {
    get(target, name) {
      const member: unknown = Reflect.get(target, name, target);
      if (typeof member !== 'function') return member;
      return async (...args: unknown[]): Promise<unknown> => {
        for (let attempt = 1; ; attempt++)
          try {
            return await Reflect.apply(member, target, args);
          } catch (error) {
            if (attempt === TRIES || !isThrottle(error) || !canWait(error))
              throw error;
          }
      };
    },
  });
}
