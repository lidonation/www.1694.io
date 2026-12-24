import { Inject, Injectable, Logger } from '@nestjs/common';
import { Slots } from '../common/slots';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import {
  CHAIN_CACHE,
  mapBounded,
  type ChainCache,
} from '../governance/gateway-actions';
import {
  ACTIONS_ON_RECORD_FROM,
  fetchTreasuryPot,
  TREASURY_CURRENT_TTL,
  treasuryPotKey,
  treasuryPotTtl,
  type GatewayPot,
} from '../upkeep/shared/treasury/treasury-pots';
import { gatewayFailureReason } from '../governance/gateway-failure';
import { cachedChainEpoch } from '../governance/profile-metrics';
import { MAX_PERIOD_EPOCHS } from './analytics-period';

export { ACTIONS_ON_RECORD_FROM, TREASURY_CURRENT_TTL };
export type { GatewayPot };
const CONCURRENCY = 8;
export type GatewayDeposit = {
  epoch: number;
  amount: string;
  updatedAt: string;
  tipEpoch: number;
};

@Injectable()
export class GatewayTreasury {
  private readonly logger = new Logger(GatewayTreasury.name);
  private readonly loading = new Map<number, Promise<GatewayPot | null>>();
  private readonly failedUntil = new Map<number, number>();
  private nextWarningAt = 0;
  private readonly reads = new Slots(CONCURRENCY);

  constructor(
    @Inject(BlockfrostService) private readonly chain: BlockfrostService,
    @Inject(CHAIN_CACHE) private readonly cache: ChainCache,
  ) {}

  async tip(): Promise<number | null> {
    return cachedChainEpoch(this.chain, (error) => this.warn(error));
  }

  async read(from: number, to: number): Promise<GatewayDeposit[]> {
    return (await this.pots(from, to)).map((pot) => ({
      epoch: pot.epoch,
      amount: pot.depositsProposal,
      updatedAt: pot.updatedAt,
      tipEpoch: pot.tipEpoch,
    }));
  }

  /** Every pot held for the range; a missing epoch is omitted, never zeroed. */
  async pots(from: number, to: number): Promise<GatewayPot[]> {
    const epochs = Array.from(
      { length: Math.max(0, to - from + 1) },
      (_, n) => from + n,
    );
    const points = await mapBounded(epochs, (epoch) => this.readEpoch(epoch));
    return points.filter((point): point is GatewayPot => point !== null);
  }

  private readEpoch(epoch: number): Promise<GatewayPot | null> {
    const now = Date.now();
    for (const [failedEpoch, until] of this.failedUntil)
      if (until <= now) this.failedUntil.delete(failedEpoch);
    if (this.failedUntil.has(epoch)) return Promise.resolve(null);
    const pending = this.loading.get(epoch);
    if (pending !== undefined) return pending;
    const read = this.reads
      .run(() => this.load(epoch))
      .catch((error: unknown) => {
        // Avoid spending the shared chain budget on the same unavailable pot
        // for every visitor. Bound memory even across disjoint requested ranges.
        if (this.failedUntil.size >= MAX_PERIOD_EPOCHS)
          this.failedUntil.delete(this.failedUntil.keys().next().value);
        this.failedUntil.set(epoch, Date.now() + TREASURY_CURRENT_TTL * 1000);
        this.warn(error);
        return null;
      })
      .finally(() => this.loading.delete(epoch));
    this.loading.set(epoch, read);
    return read;
  }

  private async load(epoch: number): Promise<GatewayPot> {
    const key = treasuryPotKey(epoch);
    const cached = await this.cache.get<GatewayPot>(key).catch(() => null);
    if (cached) return cached;
    const point = await fetchTreasuryPot(this.chain, epoch);
    await this.cache.set(key, point, treasuryPotTtl(point)).catch(() => {});
    return point;
  }

  private warn(error: unknown) {
    if (Date.now() < this.nextWarningAt) return;
    this.nextWarningAt = Date.now() + TREASURY_CURRENT_TTL * 1000;
    this.logger.warn(
      `Treasury gateway data unavailable (${gatewayFailureReason(error)})`,
    );
  }
}
