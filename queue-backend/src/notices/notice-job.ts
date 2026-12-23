import { WorkerHost } from '@nestjs/bullmq';
import { HttpException, Logger } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { GatewayGovernanceUnavailable } from '../action-surveys/shared/gateway-governance';
import { gatewayFailureReason } from '../action-surveys/shared/gateway-failure';
import type { RuntimeConfigService } from '../runtime-config/shared/runtime-config.service';

/** What a run did, as counts: this is what the dashboard shows. */
export type NoticeCounts = Record<string, number>;

/** A failure in this app's own words, safe to show on the dashboard. */
export class NoticeFailure extends Error {}

/**
 * Why something failed, for a job's stored error. Any other error's own text can carry a
 * stake address or message text, so only its status, code or class is given.
 */
export function failureReason(error: unknown): string {
  if (error instanceof NoticeFailure) return error.message;
  if (error instanceof HttpException) return `status ${error.getStatus()}`;
  if (error instanceof GatewayGovernanceUnavailable)
    return error.status ? `status ${error.status}` : 'no response';
  if (error instanceof QueryFailedError) {
    const { code } = error.driverError as { code?: unknown };
    return typeof code === 'string'
      ? `database error ${code}`
      : 'database error';
  }
  const reason = gatewayFailureReason(error);
  if (/^(timed out|status \d{3})$/.test(reason)) return reason;
  return error instanceof Error ? error.constructor.name : 'unknown error';
}

/**
 * Work a run had to leave, counted by reason. A run finishes everything else, then calls
 * `settle`, which fails the job if anything was left.
 */
export class Held {
  private readonly reasons = new Map<string, number>();

  add(error: unknown, count = 1) {
    const reason = failureReason(error);
    this.reasons.set(reason, (this.reasons.get(reason) ?? 0) + count);
  }

  settle(done: NoticeCounts): NoticeCounts {
    if (!this.reasons.size) return done;
    const total = [...this.reasons.values()].reduce((sum, n) => sum + n, 0);
    const list = (entries: Iterable<[string, number]>) =>
      [...entries].map(([name, n]) => `${name}: ${n}`).join(', ');
    throw new NoticeFailure(
      `${total} held (${list(this.reasons)}); done (${list(Object.entries(done))})`,
    );
  }
}

/** A recurring job that writes notices. A run that did not do its work fails. */
export abstract class NoticeJob extends WorkerHost {
  protected readonly logger = new Logger(this.constructor.name);

  /** Why this job is switched off, or null when it should run. */
  protected skipReason(): string | null {
    return null;
  }

  abstract run(now: Date): Promise<NoticeCounts>;

  async process(): Promise<NoticeCounts | { skipped: string }> {
    const skipped = this.skipReason();
    if (skipped) return { skipped };
    try {
      return await this.run(new Date());
    } catch (error) {
      const reason = failureReason(error);
      this.logger.warn(`Run failed: ${reason}`);
      throw new NoticeFailure(reason);
    }
  }
}

/** A notice job behind the `adder-notifications` pause switch. */
export abstract class SwitchedNoticeJob extends NoticeJob {
  constructor(
    protected readonly runtimeConfig: Pick<RuntimeConfigService, 'isEnabled'>,
  ) {
    super();
  }

  protected skipReason() {
    return this.runtimeConfig.isEnabled('adder-notifications')
      ? null
      : 'notifications are switched off';
  }
}
