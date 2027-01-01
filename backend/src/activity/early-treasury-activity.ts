import {
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { LabelledPayment } from '../analytics/early-treasury-payments';
import { EarlyTreasuryPaymentsService } from '../analytics/early-treasury-payments.service';
import {
  MAINNET_CALENDAR,
  MAINNET_CHANG_EPOCH,
} from '../common/epoch-calendar';
import {
  ACTIVITY_EPOCH_CACHE_MS,
  type ActivityBeforeGovernance,
} from './activity.types';

export interface EarlyTreasuryActivity {
  id: string;
  at: string;
  beforeGovernance: ActivityBeforeGovernance;
}

const [EPOCH_ZERO, EPOCH_LENGTH] = MAINNET_CALENDAR;
const CERTIFICATES_ENDED: EarlyTreasuryActivity = {
  id: 'mir-certificates-ended',
  at: new Date(EPOCH_ZERO + MAINNET_CHANG_EPOCH * EPOCH_LENGTH).toISOString(),
  beforeGovernance: { event: 'certificates_ended' },
};

const transferActivity = ({
  id,
  epoch,
  firstPaidAt,
  paid,
  purpose,
  transactions,
}: LabelledPayment): EarlyTreasuryActivity => ({
  id,
  at: new Date(firstPaidAt).toISOString(),
  beforeGovernance: {
    event: 'transfer',
    id,
    epoch,
    lovelace: paid,
    purpose,
    transactions: transactions.map(({ hash }) => hash),
  },
});

/** The large treasury transfers before governance and the end of MIR certificates (#930). */
@Injectable()
export class EarlyTreasuryActivityReader {
  private readonly logger = new Logger(EarlyTreasuryActivityReader.name);
  private items = [CERTIFICATES_ENDED];
  private refreshAt = 0;
  private pending: Promise<void> | undefined;
  private firstRead: Promise<void> | undefined;

  constructor(
    @Inject(EarlyTreasuryPaymentsService)
    private readonly payments: Pick<EarlyTreasuryPaymentsService, 'read'>,
    private readonly config: ConfigService,
  ) {}

  /**
   * Every item. Only the first read of this process is waited for, so that a slow gateway
   * cannot hold up the feed again and again. Without the gateway, those of the last good read.
   */
  async read(): Promise<EarlyTreasuryActivity[]> {
    if (!this.onMainnet()) return [];
    this.refresh();
    await this.firstRead;
    return this.items;
  }

  /**
   * What is already here, for the newest events. They must not wait for closed history that
   * starts tens of thousands of events further down.
   */
  known(): EarlyTreasuryActivity[] {
    if (!this.onMainnet()) return [];
    this.refresh();
    return this.items;
  }

  private onMainnet() {
    return this.config.get<string>('CARDANO_NETWORK') === 'mainnet';
  }

  private refresh() {
    if (this.pending !== undefined || this.refreshAt > Date.now()) return;
    this.pending = this.load().finally(() => {
      this.refreshAt = Date.now() + ACTIVITY_EPOCH_CACHE_MS;
      this.pending = undefined;
    });
    this.firstRead ??= this.pending;
  }

  private async load() {
    try {
      const { treasury } = await this.payments.read();
      this.items = [
        ...treasury.entries
          .filter(({ kind }) => kind === 'transfer')
          .map(transferActivity),
        CERTIFICATES_ENDED,
      ];
    } catch (error) {
      // The payments service logs when the gateway cannot answer.
      if (error instanceof ServiceUnavailableException) return;
      const reason = error instanceof Error ? error.message : 'unknown';
      this.logger.warn(`Early treasury activity could not be read: ${reason}`);
    }
  }
}
