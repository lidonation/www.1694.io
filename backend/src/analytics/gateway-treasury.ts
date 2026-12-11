import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { z } from 'zod';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import {
  CHAIN_CACHE,
  mapBounded,
  type ChainCache,
} from '../governance/gateway-actions';
import { gatewayFailureReason } from '../governance/gateway-failure';
import { cachedChainEpoch } from '../governance/profile-metrics';
import { DEFAULT_PERIOD_EPOCHS, MAX_PERIOD_EPOCHS } from './analytics-period';

export const ACTIONS_ON_RECORD_FROM = 507;
export const TREASURY_CURRENT_TTL = 60;
const CONCURRENCY = 8;
const lovelace = z.string().regex(/^\d+$/);
const rowSchema = z.object({
  epoch: z.number().int().nonnegative(),
  treasury: lovelace,
  reserves: lovelace,
  fees: lovelace,
  deposits_stake: lovelace,
  deposits_drep: lovelace,
  deposits_proposal: lovelace,
});
/** The ledger's pots at the start of one epoch, as exact lovelace strings. */
export type GatewayPot = {
  epoch: number;
  treasury: string;
  reserves: string;
  fees: string;
  depositsStake: string;
  depositsDrep: string;
  depositsProposal: string;
  updatedAt: string;
  tipEpoch: number;
};
export type GatewayDeposit = {
  epoch: number;
  amount: string;
  updatedAt: string;
  tipEpoch: number;
};

@Injectable()
export class GatewayTreasury implements OnApplicationBootstrap {
  private readonly logger = new Logger(GatewayTreasury.name);
  private readonly loading = new Map<number, Promise<GatewayPot | null>>();
  private readonly failedUntil = new Map<number, number>();
  private nextWarningAt = 0;
  private active = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(
    @Inject(BlockfrostService) private readonly chain: BlockfrostService,
    @Inject(CHAIN_CACHE) private readonly cache: ChainCache,
  ) {}

  onApplicationBootstrap() {
    void this.warm();
  }

  async tip(): Promise<number | null> {
    return cachedChainEpoch(this.chain, (error) => this.warn(error));
  }

  async warm(): Promise<void> {
    const epoch = await this.tip();
    if (epoch === null) return;
    const from = Math.max(
      ACTIONS_ON_RECORD_FROM,
      epoch - DEFAULT_PERIOD_EPOCHS + 1,
    );
    for (let first = from; first <= epoch; first += CONCURRENCY) {
      const last = Math.min(first + CONCURRENCY - 1, epoch);
      if ((await this.read(first, last)).length !== last - first + 1) return;
    }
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
    const read = this.withReadSlot(() => this.load(epoch))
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

  private async withReadSlot<T>(load: () => Promise<T>): Promise<T> {
    if (this.active < CONCURRENCY) this.active++;
    else await new Promise<void>((ready) => this.waiting.push(ready));
    try {
      return await load();
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.active--;
    }
  }

  private async load(epoch: number): Promise<GatewayPot> {
    const key = `analytics:treasury-pots:v1:${epoch}`;
    const cached = await this.cache.get<GatewayPot>(key).catch(() => null);
    if (cached) return cached;
    const envelope = await this.chain.readGatewayGovernance<unknown>(
      'treasury',
      { from: epoch, to: epoch },
    );
    const rows = z.array(rowSchema).parse(envelope.data);
    if (
      rows.length !== 1 ||
      rows[0].epoch !== epoch ||
      epoch > envelope.epoch ||
      !Number.isFinite(Date.parse(envelope.updated_at))
    ) {
      throw new Error('Treasury snapshot unavailable for requested epoch');
    }
    const row = rows[0];
    const point: GatewayPot = {
      epoch,
      treasury: row.treasury,
      reserves: row.reserves,
      fees: row.fees,
      depositsStake: row.deposits_stake,
      depositsDrep: row.deposits_drep,
      depositsProposal: row.deposits_proposal,
      updatedAt: envelope.updated_at,
      tipEpoch: envelope.epoch,
    };
    // Leave room for near-tip rollbacks before putting a snapshot in the permanent cache.
    await this.cache
      .set(
        key,
        point,
        epoch <= envelope.epoch - 2 ? undefined : TREASURY_CURRENT_TTL,
      )
      .catch(() => {});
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
