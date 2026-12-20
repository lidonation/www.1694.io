import { outboundFetch } from '../common/http/shared/http-client';
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { budgetUpstreamSyncEnabled } from '../budget-upstream/sync-enabled';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { CycleKey } from './budget-upstream-sync.read';

type Alert = CycleKey & { observed_version: number | null };

@Injectable()
export class BudgetSyncAlertService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private static readonly checkIntervalMs = 5 * 60_000;
  private readonly logger = new Logger(BudgetSyncAlertService.name);

  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    private readonly config: ConfigService,
  ) {}

  onModuleInit() {
    if (!budgetUpstreamSyncEnabled()) return;
    // The hourly job may itself be stalled. Do not depend on BullMQ for this check.
    const check = async () => {
      await this.report();
      if (this.timer) {
        this.timer = setTimeout(
          () => void check(),
          BudgetSyncAlertService.checkIntervalMs,
        ).unref();
      }
    };
    this.timer = setTimeout(() => void check(), 0).unref();
  }

  onModuleDestroy() {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  async report() {
    try {
      const alerts = await this.db.query<Alert[]>(`
        WITH candidates AS (
          SELECT s.group_slug, s.cycle_slug, r.observed_version
          FROM budget_upstream_source s
          -- A worker may record a re-certification just before midnight UTC
          -- and report just after. Prefer today, never replay a claimed day.
          LEFT JOIN LATERAL (
            SELECT o.observed_version FROM budget_upstream_recertification o
            WHERE (o.group_slug, o.cycle_slug) = (s.group_slug, s.cycle_slug)
              AND o.observed_day BETWEEN (now() AT TIME ZONE 'UTC')::date - 1
                                     AND (now() AT TIME ZONE 'UTC')::date
              AND NOT EXISTS (
                SELECT 1 FROM budget_upstream_alert a
                WHERE (a.group_slug, a.cycle_slug, a.alert_day) =
                      (o.group_slug, o.cycle_slug, o.observed_day)
              )
            ORDER BY o.observed_day DESC LIMIT 1
          ) r ON s.frozen_at IS NOT NULL
          WHERE (s.frozen_at IS NULL AND s.last_success_at < now() - interval '3 hours')
             OR r.observed_version IS NOT NULL
        ), claimed AS (
          INSERT INTO budget_upstream_alert (group_slug, cycle_slug, alert_day)
          SELECT group_slug, cycle_slug, (now() AT TIME ZONE 'UTC')::date
          FROM candidates ORDER BY group_slug, cycle_slug
          ON CONFLICT DO NOTHING RETURNING group_slug, cycle_slug
        )
        SELECT candidates.* FROM candidates JOIN claimed USING (group_slug, cycle_slug)
      `);
      const network = this.config.get<string>('CARDANO_NETWORK') || 'local';
      // All claims are committed. Log the full batch before any network wait.
      const deliveries = alerts.map((alert) => {
        const cycle = `${alert.group_slug}/${alert.cycle_slug}`;
        const detail =
          alert.observed_version === null
            ? 'last successful sync was over 3 hours ago'
            : `Ekklesia re-certified (version ${alert.observed_version}); frozen data unchanged`;
        const message = `[${network}] Intersect budget sync: ${cycle}: ${detail}`;
        this.logger.error(message);
        return { message, cycle };
      });
      // Serialize requests to the same webhook to avoid bursts.
      for (const { message, cycle } of deliveries) {
        await this.deliver(message, cycle);
      }
    } catch {
      this.logger.warn('Could not evaluate Intersect budget sync alerts');
    }
  }

  private async deliver(message: string, cycle: string) {
    const webhook = this.config.get<string>(
      'BUDGET_UPSTREAM_ALERT_SLACK_WEBHOOK_URL',
    );
    if (!webhook) return;
    try {
      if (
        !/^https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/.test(
          webhook,
        )
      ) {
        throw new Error('Invalid Slack incoming webhook');
      }
      const response = await outboundFetch(webhook, {
        upstream: 'slack',
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: 'Intersect budget sync alert',
          blocks: [
            { type: 'section', text: { type: 'plain_text', text: message } },
          ],
        }),
      });
      await response.body?.cancel();
      if (!response.ok) throw new Error('Slack rejected alert');
    } catch {
      this.logger.warn(
        `Could not deliver Intersect budget sync alert for ${cycle}`,
      );
    }
  }
}
