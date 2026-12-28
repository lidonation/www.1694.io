import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { sendSlackAlert } from '../slack-alert/slack-alert';
import {
  TreasuryLedgerStore,
  type BalanceAlert,
} from './treasury-ledger.store';

/** One alert when a contract stops balancing and one when it balances again (#869). */
@Injectable()
export class BalanceAlerts {
  private readonly logger = new Logger(BalanceAlerts.name);

  constructor(
    private readonly store: TreasuryLedgerStore,
    private readonly config: ConfigService,
  ) {}

  /** Runs inside the tracking job. It has no timer of its own. */
  async send(network: string): Promise<void> {
    // The same channel as the Intersect budget sync alerts.
    const webhook = this.config.get<string>(
      'BUDGET_UPSTREAM_ALERT_SLACK_WEBHOOK_URL',
    );
    const site = this.config.get<string>('CARDANO_NETWORK') || 'local';
    await this.store.deliverAlerts(network, async (alert) => {
      const message = `[${site}] Treasury contract ${alert.label ?? alert.instanceId} on ${network} ${describe(alert)}`;
      if (alert.problem) this.logger.error(message);
      else this.logger.log(message);
      if (!webhook) return true;
      try {
        await sendSlackAlert(webhook, 'Treasury balance alert', message);
        return true;
      } catch {
        this.logger.warn(
          `Could not deliver the treasury balance alert for ${alert.instanceId}. The next run sends it again`,
        );
        return false;
      }
    });
  }
}

function describe({ problem, readBlock, readAt }: BalanceAlert): string {
  if (!problem) return 'balances again. Its figures are available again.';
  const last = readAt
    ? `The last good reading was at block ${readBlock}, ${readAt.toISOString()}.`
    : 'It has no good reading yet.';
  return `does not balance, so its figures are unavailable: ${problem}. ${last}`;
}
