import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  assetOf,
  decimalAmount,
} from '../governance-core/treasury/treasury-assets';
import { sendSlackAlert } from '../slack-alert/slack-alert';
import { SundaeStore, type DifferenceAlert } from './sundae.store';

const MAX_LINES = 15;
/** Slack refuses a block of over 3,000 characters, and would refuse it on every run. */
const MAX_LENGTH = 2_900;

/** One message for every difference that is new or has changed size (#874). */
@Injectable()
export class DifferenceAlerts {
  private readonly logger = new Logger(DifferenceAlerts.name);

  constructor(
    private readonly store: SundaeStore,
    private readonly config: ConfigService,
  ) {}

  /**
   * False when Slack did not take the message. It is then sent again on the next run.
   * Without a webhook nobody was told, so the differences stay due and only the log has them.
   */
  async send(network: string): Promise<boolean> {
    // The same channel as the treasury balance alerts.
    const webhook = this.config.get<string>(
      'BUDGET_UPSTREAM_ALERT_SLACK_WEBHOOK_URL',
    );
    const site = this.config.get<string>('CARDANO_NETWORK') || 'local';
    const delivered = await this.store.deliverAlerts(
      network,
      async (alerts) => {
        const lines = alerts.slice(0, MAX_LINES).map(describe);
        if (alerts.length > MAX_LINES)
          lines.push(`and ${alerts.length - MAX_LINES} more`);
        const message = [
          `[${site}] Sundae and the chain disagree on what ${alerts.length === 1 ? 'a project was' : 'projects were'} paid. Our figures are unchanged.`,
          ...lines,
        ]
          .join('\n')
          .slice(0, MAX_LENGTH);
        this.logger.warn(message);
        if (!webhook) return false;
        try {
          await sendSlackAlert(webhook, 'Sundae treasury comparison', message);
          return true;
        } catch {
          return false;
        }
      },
    );
    return delivered || !webhook;
  }
}

function describe({
  instance,
  projectId,
  asset,
  chain,
  sundae,
}: DifferenceAlert): string {
  const said = (amount: string | null) =>
    amount === null ? 'no such project' : format(BigInt(amount), asset);
  return `${projectId.slice(0, 60)} (${instance.slice(0, 60)}): Sundae ${said(sundae)}, chain ${said(chain)}`;
}

function format(amount: bigint, asset: string): string {
  const { unit, ticker, decimals } = assetOf(asset);
  const [whole, fraction] = decimalAmount(amount, decimals).split('.');
  const figure = `${BigInt(whole).toLocaleString('en')}${fraction ? `.${fraction}` : ''}`;
  return decimals ? `${figure} ${ticker}` : `${figure} of ${unit}`;
}
