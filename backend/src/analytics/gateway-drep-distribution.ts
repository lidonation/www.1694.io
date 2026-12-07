import { Inject, Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import {
  CHAIN_CACHE,
  mapBounded,
  type ChainCache,
} from '../governance/gateway-actions';
import { gatewayFailureReason } from '../governance/gateway-failure';
import type { VotingPowerConcentration } from '../common/types';
import { MAX_PERIOD_EPOCHS } from './analytics-period';
import type { DRepVotingPowerLovelace } from './drep-analytics.types';

export const DREP_DISTRIBUTION_CURRENT_TTL = 60;
/** A distribution larger than this is not read page by page for concentration. */
export const MAX_DISTRIBUTION_PAGES = 50;
const PAGE = 100;
const lovelace = z.string().regex(/^\d+$/);
const summarySchema = z.object({
  epoch: z.number().int().nonnegative(),
  dreps: z.number().int().nonnegative(),
  active_dreps: z.number().int().nonnegative(),
  active_lovelace: lovelace,
  inactive_lovelace: lovelace,
  always_abstain_lovelace: lovelace,
  always_no_confidence_lovelace: lovelace,
});
const memberSchema = z.object({
  drep_id: z.string(),
  amount: lovelace,
  active: z.boolean().nullable(),
});

export type GatewayDRepEpoch = {
  epoch: number;
  registered: number;
  active: number;
  votingPower: DRepVotingPowerLovelace;
  /** null when the per-DRep pages could not be read in full. */
  concentration: VotingPowerConcentration | null;
  updatedAt: string;
  tipEpoch: number;
};

function share(part: bigint, total: bigint): number {
  // Same precision as the directory's concentration figures.
  return total > 0n ? Number((part * 100_000_000n) / total) / 1_000_000 : 0;
}

/** Same ranking as the directory: active individual DReps only. */
export function concentrationOf(amounts: bigint[]): VotingPowerConcentration {
  const ranked = amounts.toSorted((a, b) => (a > b ? -1 : a < b ? 1 : 0));
  const total = ranked.reduce((sum, n) => sum + n, 0n);
  const top = (n: number) =>
    share(
      ranked.slice(0, n).reduce((sum, a) => sum + a, 0n),
      total,
    );
  return { top10: top(10), top25: top(25), top50: top(50), top100: top(100) };
}

/**
 * Per-epoch DRep distribution from the gateway. Finished epochs are cached
 * permanently; the two newest have a short TTL. Failed epochs are gaps.
 */
@Injectable()
export class GatewayDRepDistribution {
  private readonly logger = new Logger(GatewayDRepDistribution.name);
  private readonly loading = new Map<
    number,
    Promise<GatewayDRepEpoch | null>
  >();
  private readonly failedUntil = new Map<number, number>();
  private nextWarningAt = 0;

  constructor(
    @Inject(BlockfrostService) private readonly chain: BlockfrostService,
    @Inject(CHAIN_CACHE) private readonly cache: ChainCache,
  ) {}

  async read(from: number, to: number): Promise<GatewayDRepEpoch[]> {
    const epochs = Array.from(
      { length: Math.max(0, to - from + 1) },
      (_, n) => from + n,
    );
    const points = await mapBounded(epochs, (epoch) => this.readEpoch(epoch));
    return points.filter((p): p is GatewayDRepEpoch => p !== null);
  }

  private readEpoch(epoch: number): Promise<GatewayDRepEpoch | null> {
    const now = Date.now();
    for (const [failed, until] of this.failedUntil)
      if (until <= now) this.failedUntil.delete(failed);
    if (this.failedUntil.has(epoch)) return Promise.resolve(null);
    const pending = this.loading.get(epoch);
    if (pending !== undefined) return pending;
    const read = this.load(epoch)
      .catch((error: unknown) => {
        if (this.failedUntil.size >= MAX_PERIOD_EPOCHS)
          this.failedUntil.delete(this.failedUntil.keys().next().value);
        this.failedUntil.set(
          epoch,
          Date.now() + DREP_DISTRIBUTION_CURRENT_TTL * 1000,
        );
        this.warn(error);
        return null;
      })
      .finally(() => this.loading.delete(epoch));
    this.loading.set(epoch, read);
    return read;
  }

  private async load(epoch: number): Promise<GatewayDRepEpoch> {
    const key = `analytics:drep-distribution:v1:${epoch}`;
    const cached = await this.cache
      .get<GatewayDRepEpoch>(key)
      .catch(() => null);
    if (cached) return cached;
    const envelope = await this.chain.readGatewayGovernance<unknown>(
      `drep-distribution/${epoch}`,
    );
    const s = summarySchema.parse(envelope.data);
    if (
      s.epoch !== epoch ||
      epoch > envelope.epoch ||
      !Number.isFinite(Date.parse(envelope.updated_at))
    )
      throw new Error('DRep distribution unavailable for requested epoch');
    const active = BigInt(s.active_lovelace);
    const abstain = BigInt(s.always_abstain_lovelace);
    const noConfidence = BigInt(s.always_no_confidence_lovelace);
    const point: GatewayDRepEpoch = {
      epoch,
      registered: s.dreps,
      active: s.active_dreps,
      votingPower: {
        delegatedToDReps: active.toString(),
        alwaysAbstain: abstain.toString(),
        alwaysNoConfidence: noConfidence.toString(),
        total: (active + abstain + noConfidence).toString(),
      },
      concentration: await this.concentration(epoch, active).catch(
        (error: unknown) => {
          this.warn(error);
          return null;
        },
      ),
      updatedAt: envelope.updated_at,
      tipEpoch: envelope.epoch,
    };
    // A missing concentration is retried with the near-tip TTL, never pinned.
    const final = epoch <= envelope.epoch - 2 && point.concentration !== null;
    await this.cache
      .set(key, point, final ? undefined : DREP_DISTRIBUTION_CURRENT_TTL)
      .catch(() => {});
    return point;
  }

  private async concentration(
    epoch: number,
    activeTotal: bigint,
  ): Promise<VotingPowerConcentration> {
    const amounts: bigint[] = [];
    let after: string | null | undefined;
    let pages = 0;
    do {
      if (++pages > MAX_DISTRIBUTION_PAGES)
        throw new Error('DRep distribution exceeds the page budget');
      const page = await this.chain.readGatewayGovernance<unknown>(
        `drep-distribution/${epoch}/dreps`,
        { limit: PAGE, ...(after ? { after } : {}) },
      );
      for (const row of z.array(memberSchema).parse(page.data))
        if (row.active === true && row.drep_id.startsWith('drep1'))
          amounts.push(BigInt(row.amount));
      after = page.next_cursor;
    } while (after);
    // Guard against a page set from a different snapshot than the summary.
    if (amounts.reduce((sum, n) => sum + n, 0n) !== activeTotal)
      throw new Error('DRep distribution pages disagree with the summary');
    return concentrationOf(amounts);
  }

  private warn(error: unknown) {
    if (Date.now() < this.nextWarningAt) return;
    this.nextWarningAt = Date.now() + DREP_DISTRIBUTION_CURRENT_TTL * 1000;
    this.logger.warn(
      `DRep distribution gateway data unavailable (${gatewayFailureReason(error)})`,
    );
  }
}
