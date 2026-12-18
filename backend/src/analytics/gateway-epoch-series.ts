import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { mapBounded, type ChainCache } from '../governance/gateway-actions';
import { gatewayFailureReason } from '../governance/gateway-failure';
import type { RuntimeConfigService } from '../runtime-config/runtime-config.service';
import type { BackendRuntimeSettingId } from '../runtime-config/runtime-settings.contract';
import type { DelegationSeries } from './delegation-analytics.types';
import type { EpochPeriod } from './drep-analytics.types';

const WINDOW = 100;
const TTL_SECONDS = 60;
export const lovelace = z.string().regex(/^\d+$/).max(20);

/** One per-epoch gateway feed of the stake writer (docs/specs/625-gateway-analytics.md). */
export interface EpochFeed<Row extends { epoch: number }, Point> {
  route: string;
  setting: BackendRuntimeSettingId;
  /** Each gateway row; anything else drops its whole window as a gap. */
  row: z.ZodType<Row & { observed_at: string }>;
  point: (row: Row) => Point;
  /**
   * How many epochs behind the open one an epoch settles: 1 for an opening,
   * 2 for movements, which the next opening closes.
   */
  lag: 1 | 2;
  gapReason: string;
}

type Observation<Point> = { epoch: number; observedAt: string; point: Point };

/**
 * Reads a gateway feed in fixed 100-epoch windows, cached for 60 seconds with
 * its gaps and coalesced in-process, like the staked-ADA reader. A window
 * that is malformed or inconsistent is a gap, never repaired.
 */
export class GatewayEpochSeries<Row extends { epoch: number }, Point> {
  private readonly logger: Logger;
  private readonly pending = new Map<number, Promise<Observation<Point>[]>>();
  private nextWarningAt = 0;

  constructor(
    private readonly feed: EpochFeed<Row, Point>,
    private readonly runtime: Pick<RuntimeConfigService, 'isEnabled'>,
    private readonly config: ConfigService,
    private readonly chain: BlockfrostService,
    private readonly cache: ChainCache,
  ) {
    this.logger = new Logger(`GatewayEpochSeries:${feed.route}`);
  }

  /** `chainEpoch` is the open epoch; null when the feed is off or unsupported. */
  async read(
    period: EpochPeriod,
    chainEpoch: number,
  ): Promise<DelegationSeries<Point> | null> {
    const network = this.config.get<string>('CARDANO_NETWORK');
    if (
      !['preview', 'mainnet'].includes(network ?? '') ||
      !this.runtime.isEnabled(this.feed.setting)
    )
      return null;
    const windows: number[] = [];
    for (
      let from = Math.floor(period.from / WINDOW) * WINDOW;
      from <= period.to;
      from += WINDOW
    )
      windows.push(from);
    const observations = (
      await mapBounded(windows, (from) => this.readWindow(from))
    )
      .flat()
      .filter(({ epoch }) => epoch >= period.from && epoch <= period.to);
    const latest = observations.at(-1);
    const complete = observations.length === period.to - period.from + 1;
    const settledEnd = Math.min(period.to, chainEpoch - this.feed.lag);
    const settledGap =
      observations.filter(({ epoch }) => epoch <= settledEnd).length <
      Math.max(0, settledEnd - period.from + 1);
    return {
      source: `Cardano gateway / ${this.feed.route}`,
      status: complete ? 'complete' : latest ? 'partial' : 'unavailable',
      // A bounded response cannot certify the first epoch in the whole feed.
      onRecordFromEpoch: null,
      latestEpoch: latest?.epoch ?? null,
      updatedAt: latest?.observedAt ?? null,
      points: observations.map(({ point }) => point),
      reason: complete
        ? null
        : settledGap
          ? this.feed.gapReason
          : 'latest_epoch_not_settled',
    };
  }

  private readWindow(from: number): Promise<Observation<Point>[]> {
    const existing = this.pending.get(from);
    if (existing !== undefined) return existing;
    const read = this.loadWindow(from).finally(() => this.pending.delete(from));
    this.pending.set(from, read);
    return read;
  }

  private async loadWindow(from: number): Promise<Observation<Point>[]> {
    // v2: cached windows hold { epoch, observedAt, point }, not v1's flat rows.
    const key = `analytics:${this.feed.route}:v2:${from}`;
    const cached: Observation<Point>[] | null = await this.cache
      .get<Observation<Point>[]>(key)
      .catch((): null => null);
    if (cached !== null) return cached;
    let observations: Observation<Point>[] = [];
    try {
      const to = Math.min(from + WINDOW - 1, 2_147_483_647);
      const answer = await this.chain.readGatewayGovernance<unknown>(
        this.feed.route,
        { from, to },
      );
      const seen = new Set<number>();
      observations = z
        .array(this.feed.row)
        .min(1)
        .max(WINDOW)
        .parse(answer.data)
        .map((row) => {
          if (
            row.epoch < from ||
            row.epoch > to ||
            row.epoch + this.feed.lag > answer.epoch ||
            seen.has(row.epoch)
          )
            throw new Error(`inconsistent ${this.feed.route} window`);
          seen.add(row.epoch);
          return {
            epoch: row.epoch,
            observedAt: row.observed_at,
            point: this.feed.point(row),
          };
        })
        .sort((a, b) => a.epoch - b.epoch);
    } catch (error) {
      if (Date.now() >= this.nextWarningAt) {
        this.nextWarningAt = Date.now() + TTL_SECONDS * 1000;
        this.logger.warn(
          `Gateway ${this.feed.route} data unavailable (${gatewayFailureReason(error)})`,
        );
      }
    }
    // Also cache gaps briefly: do not pin backfills or rolled-back observations.
    await this.cache.set(key, observations, TTL_SECONDS).catch(() => {});
    return observations;
  }
}
