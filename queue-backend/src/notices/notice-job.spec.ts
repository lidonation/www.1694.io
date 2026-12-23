import { HttpException, Logger } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GatewayGovernanceUnavailable } from '../action-surveys/shared/gateway-governance';
import { Held, NoticeFailure, NoticeJob } from './notice-job';

const secret = 'stake1uxprivate';

class Probe extends NoticeJob {
  constructor(
    readonly run: () => Promise<Record<string, number>>,
    private readonly off: string | null = null,
  ) {
    super();
  }

  protected skipReason() {
    return this.off;
  }
}

beforeEach(() => {
  vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('notice jobs', () => {
  it('succeeds without running when switched off, and says why', async () => {
    const run = vi.fn();
    await expect(new Probe(run, 'switched off').process()).resolves.toEqual({
      skipped: 'switched off',
    });
    expect(run).not.toHaveBeenCalled();
  });

  it.each([
    [new Error(`${secret} is unknown`), 'Error'],
    [new HttpException(`${secret} rejected`, 502), 'status 502'],
    [new GatewayGovernanceUnavailable(`accounts/${secret}`, 503), 'status 503'],
    [
      new QueryFailedError(
        'INSERT',
        [secret],
        Object.assign(new Error(`bad value ${secret}`), { code: '22P02' }),
      ),
      'database error 22P02',
    ],
    [secret, 'unknown error'],
    [new NoticeFailure('poll not indexed yet'), 'poll not indexed yet'],
  ])(
    'fails with a reason that carries no personal data (%#)',
    async (error, reason) => {
      const failed: unknown = await new Probe(vi.fn().mockRejectedValue(error))
        .process()
        .catch((e: unknown) => e);
      expect(failed).toBeInstanceOf(Error);
      expect((failed as Error).message).toBe(reason);
      expect((failed as Error).cause).toBeUndefined();
      expect((failed as Error).stack).not.toContain(secret);
    },
  );

  it('counts what was held by reason, next to what was done', () => {
    const held = new Held();
    expect(held.settle({ votes: 2 })).toEqual({ votes: 2 });
    held.add(new GatewayGovernanceUnavailable('votes', 503), 2);
    held.add(new Error(secret));
    expect(() => held.settle({ votes: 2 })).toThrow(
      '3 held (status 503: 2, Error: 1); done (votes: 2)',
    );
  });
});
