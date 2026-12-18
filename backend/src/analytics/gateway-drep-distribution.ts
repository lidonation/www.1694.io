import { Inject, Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import {
  CHAIN_CACHE,
  mapBounded,
  type ChainCache,
} from '../governance/gateway-actions';
import { gatewayConcentration } from '../governance/gateway-concentration';
import { gatewayFailureReason } from '../governance/gateway-failure';
import type { VotingPowerConcentration } from '../common/types';
import { MAX_PERIOD_EPOCHS } from './analytics-period';
import type { DRepVotingPowerLovelace } from './drep-analytics.types';

export const DREP_DISTRIBUTION_CURRENT_TTL = 60;
const lovelace = z.string().regex(/^\d+$/);
const summarySchema = z.object({
  epoch: z.number().int().nonnegative(),
  dreps: z.number().int().nonnegative(),
  active_dreps: z.number().int().nonnegative(),
  active_lovelace: lovelace,
  inactive_lovelace: lovelace,
  always_abstain_lovelace: lovelace,
  always_no_confidence_lovelace: lovelace,
  concentration: z.unknown().optional(),
});
/** Percentages of active stake, ranked like the directory's figures. */
const concentrationSchema = gatewayConcentration.refine(
  (c) => c.top10 <= c.top25 && c.top25 <= c.top50 && c.top50 <= c.top100,
);

export type GatewayDRepEpoch = {
  epoch: number;
  registered: number;
  registeredLovelace: string;
  active: number;
  votingPower: DRepVotingPowerLovelace;
  /** null when the summary carries no valid concentration. */
  concentration: VotingPowerConcentration | null;
  updatedAt: string;
  tipEpoch: number;
};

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
    const key = `analytics:drep-distribution:v2:${epoch}`;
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
      registeredLovelace: (active + BigInt(s.inactive_lovelace)).toString(),
      active: s.active_dreps,
      votingPower: {
        delegatedToDReps: active.toString(),
        alwaysAbstain: abstain.toString(),
        alwaysNoConfidence: noConfidence.toString(),
        total: (active + abstain + noConfidence).toString(),
      },
      concentration: this.concentration(s.concentration),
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

  private concentration(given: unknown): VotingPowerConcentration | null {
    const parsed = concentrationSchema.safeParse(given);
    if (parsed.success) return parsed.data;
    this.warn(
      new Error(
        given === undefined || given === null
          ? 'summary has no concentration'
          : 'summary concentration is invalid',
      ),
    );
    return null;
  }

  private warn(error: unknown) {
    if (Date.now() < this.nextWarningAt) return;
    this.nextWarningAt = Date.now() + DREP_DISTRIBUTION_CURRENT_TTL * 1000;
    this.logger.warn(
      `DRep distribution gateway data unavailable (${gatewayFailureReason(error)})`,
    );
  }
}
