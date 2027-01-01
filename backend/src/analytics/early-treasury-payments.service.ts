import {
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource } from 'typeorm';
import type { ZodType } from 'zod';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { HttpCacheOptions } from '../common/http/shared/http-cache-policy';
import { CHAIN_CACHE, type ChainCache } from '../governance/gateway-actions';
import { gatewayFailureReason } from '../governance/gateway-failure';
import { readFundedEntities } from '../entity-registry/catalyst-funds.reader';
import type { PaymentLabel } from '../treasury-matches/payment-labels.contract';
import { readPaymentLabels } from '../treasury-matches/payment-labels.reader';
import {
  batchesSchema,
  type CatalystTransfers,
  catalystTransfers,
  type EarlyTreasuryPayments,
  paymentGroup,
  type PaymentsByPot,
  paymentsByPot,
  type WalletEarlyPayments,
  walletPayments,
  walletPaymentsSchema,
  withLabel,
} from './early-treasury-payments';

const ROUTE = 'treasury/mir-batches';
const SOURCE = 'Cardano gateway / payments before governance';
/** This history is closed. The hour only limits how long a corrected answer waits. */
const TTL = 60 * 60;
const WARNING_INTERVAL = 60_000;
type Snapshot = { payments: PaymentsByPot; readAt: string; epoch: number };

@Injectable()
export class EarlyTreasuryPaymentsService {
  private readonly logger = new Logger(EarlyTreasuryPaymentsService.name);
  private pending?: Promise<Snapshot>;
  /** When each message can be logged again. */
  private readonly nextWarnings = new Map<string, number>();

  constructor(
    @Inject(BlockfrostService) private readonly chain: BlockfrostService,
    @Inject(CHAIN_CACHE) private readonly cache: ChainCache,
    @Inject(ConfigService) private readonly config: ConfigService,
    @InjectDataSource() private readonly db: DataSource,
  ) {}

  /** Throws 503 when the gateway cannot answer, so labels are never sent without amounts. */
  async read(): Promise<EarlyTreasuryPayments> {
    const { payments, readAt, epoch } = await this.snapshot();
    const labels = await readPaymentLabels(
      this.db,
      this.config.get<string>('CARDANO_NETWORK'),
      [...payments.treasury, ...payments.reserves].map(({ id }) => id),
      { warn: (message: string) => this.warn(message) },
    );
    return {
      source: { name: SOURCE, readAt, epoch },
      treasury: paymentGroup(payments.treasury, labels),
      reserves: paymentGroup(payments.reserves, labels),
    };
  }

  /** What one address was paid. */
  async readWallet(stakeAddress: string): Promise<WalletEarlyPayments> {
    const network = this.config.get<string>('CARDANO_NETWORK');
    const { payments, readAt } = await this.fromGateway(async () => {
      const { data, readAt } = await this.readAll(
        `stake/${stakeAddress}/mir-payments`,
        walletPaymentsSchema,
      );
      return { payments: walletPayments(data, network), readAt };
    });
    const labels = payments.length
      ? await readPaymentLabels(
          this.db,
          network,
          payments.map(({ id }) => id),
        )
      : new Map<string, PaymentLabel>();
    return {
      source: { name: SOURCE, readAt },
      payments: payments.map((payment) => withLabel(payment, labels)),
    };
  }

  /** The transfers behind Catalyst awards. Like `read`, it throws 503 without the gateway. */
  async catalystTransfers(): Promise<CatalystTransfers> {
    const transfers = catalystTransfers((await this.read()).treasury.entries);
    const funds = [...new Set(transfers.flatMap(({ funds }) => funds))];
    return {
      transfers,
      funds: await readFundedEntities(
        this.db,
        funds.sort((a, b) => b - a),
      ),
    };
  }

  private snapshot(): Promise<Snapshot> {
    this.pending ??= this.load().finally(() => {
      this.pending = undefined;
    });
    return this.pending;
  }

  private async load(): Promise<Snapshot> {
    const network = this.config.get<string>('CARDANO_NETWORK');
    const key = `analytics:early-treasury-payments:v2:${network}`;
    const cached = await this.cache.get<Snapshot>(key).catch((): null => null);
    if (cached) return cached;
    return this.fromGateway(async () => {
      const { data, readAt, epoch } = await this.readAll(ROUTE, batchesSchema, {
        // The raw answer has wallets that must not be kept, so only our own entries are cached.
        bypass: true,
      });
      const payments = paymentsByPot(data, network);
      // Mainnet has payments from both pots, so an empty one is a gap and not a zero.
      if (
        network === 'mainnet' &&
        !(payments.treasury.length && payments.reserves.length)
      )
        throw new Error('a pot without payments on Mainnet');
      const snapshot = { payments, readAt, epoch };
      await this.cache.set(key, snapshot, TTL).catch(() => {});
      return snapshot;
    });
  }

  private async readAll<Row extends { epoch: number }>(
    route: string,
    schema: ZodType<Row[]>,
    cache?: HttpCacheOptions,
  ): Promise<{ data: Row[]; readAt: string; epoch: number }> {
    const answer = await this.chain.readGatewayGovernance<unknown>(
      route,
      {},
      undefined,
      cache,
    );
    const data = schema.parse(answer.data);
    if (answer.next_cursor || data.some(({ epoch }) => epoch > answer.epoch))
      throw new Error('incomplete list of MIR payments');
    return {
      data,
      readAt: new Date(answer.updated_at).toISOString(),
      epoch: answer.epoch,
    };
  }

  private async fromGateway<T>(read: () => Promise<T>): Promise<T> {
    try {
      return await read();
    } catch (error) {
      this.warn(
        `Early treasury payments unavailable (${gatewayFailureReason(error)})`,
      );
      throw new ServiceUnavailableException(
        'Treasury payments from before governance are unavailable',
        { cause: error },
      );
    }
  }

  private warn(message: string): void {
    const now = Date.now();
    if (now < (this.nextWarnings.get(message) ?? 0)) return;
    this.nextWarnings.set(message, now + WARNING_INTERVAL);
    this.logger.warn(message);
  }
}
