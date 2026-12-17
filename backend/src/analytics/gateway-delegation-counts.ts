import { RuntimeConfigService } from '../runtime-config/runtime-config.service';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import {
  CHAIN_CACHE,
  mapBounded,
  type ChainCache,
} from '../governance/gateway-actions';
import { gatewayFailureReason } from '../governance/gateway-failure';
import type { DelegationAnalytics } from './delegation-analytics.types';
import type { EpochPeriod } from './drep-analytics.types';

const ROUTE = 'delegation-count';
const WINDOW = 100;
const TTL_SECONDS = 60;
/** Also the Delegation service's fallback label when the reader throws. */
export const DELEGATOR_COUNT_SOURCE =
  'Cardano gateway / delegation-count (DRep only)';
type DelegatorCountPoint = { epoch: number; count: number };
const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
/**
 * `addresses` is the broader count (automatic options included) kept for
 * other gateway consumers; only `dreps` is published. A row stored before the
 * gateway projected `dreps` stays a gap.
 */
const rows = z
  .array(
    z
      .object({
        epoch: z.number().int().nonnegative(),
        observed_at: z.iso.datetime(),
        addresses: count,
        dreps: count.nullish().transform((dreps) => dreps ?? null),
      })
      .refine((row) => row.dreps === null || row.dreps <= row.addresses),
  )
  .min(1)
  .max(WINDOW);
type Observation = DelegatorCountPoint & { observedAt: string };

@Injectable()
export class GatewayDelegationCounts {
  private readonly logger = new Logger(GatewayDelegationCounts.name);
  private readonly pending = new Map<number, Promise<Observation[]>>();
  private nextWarningAt = 0;

  constructor(
    @Inject(RuntimeConfigService)
    private readonly runtime: Pick<RuntimeConfigService, 'isEnabled'>,
    @Inject(ConfigService) private readonly config: ConfigService,
    @Inject(BlockfrostService) private readonly chain: BlockfrostService,
    @Inject(CHAIN_CACHE) private readonly cache: ChainCache,
  ) {}

  /**
   * `chainEpoch` is the open epoch: the projection only records closed
   * epochs, so its absence is reported apart from a real gap.
   */
  async read(
    period: EpochPeriod,
    chainEpoch: number,
  ): Promise<DelegationAnalytics['delegators']> {
    const network = this.config.get<string>('CARDANO_NETWORK');
    if (
      !['preview', 'mainnet'].includes(network ?? '') ||
      !this.runtime.isEnabled('delegation-count')
    )
      return {
        source: DELEGATOR_COUNT_SOURCE,
        status: 'unavailable',
        points: [],
        onRecordFromEpoch: null,
        latestEpoch: null,
        updatedAt: null,
        reason: 'delegation_count_disabled',
      };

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
    const settledEnd = Math.min(period.to, chainEpoch - 1);
    const settledGap =
      observations.filter(({ epoch }) => epoch <= settledEnd).length <
      Math.max(0, settledEnd - period.from + 1);
    let status: 'complete' | 'partial' | 'unavailable' = 'unavailable';
    if (latest) status = 'partial';
    if (complete) status = 'complete';
    let reason: string | null = 'latest_epoch_not_settled';
    if (settledGap) reason = 'gateway_delegation_count_gap';
    if (complete) reason = null;
    return {
      source: DELEGATOR_COUNT_SOURCE,
      status,
      // A bounded response cannot certify the first epoch in the whole projection.
      onRecordFromEpoch: null,
      latestEpoch: latest?.epoch ?? null,
      updatedAt: latest?.observedAt ?? null,
      points: observations.map(
        ({ observedAt: _observedAt, ...point }) => point,
      ),
      reason,
    };
  }

  private readWindow(from: number): Promise<Observation[]> {
    const existing = this.pending.get(from);
    if (existing !== undefined) return existing;
    const read = this.loadWindow(from).finally(() => this.pending.delete(from));
    this.pending.set(from, read);
    return read;
  }

  private async loadWindow(from: number): Promise<Observation[]> {
    const key = `analytics:delegation-count:v2:${this.config.get<string>('CARDANO_NETWORK')}:${from}`;
    const cached: Observation[] | null = await this.cache
      .get<Observation[]>(key)
      .catch((): null => null);
    if (cached !== null) return cached;
    let observations: Observation[] = [];
    try {
      const to = Math.min(from + WINDOW - 1, 2_147_483_647);
      const answer = await this.chain.readGatewayGovernance<unknown>(ROUTE, {
        from,
        to,
      });
      const seen = new Set<number>();
      observations = rows
        .parse(answer.data)
        .flatMap((row) => {
          if (
            row.epoch < from ||
            row.epoch > to ||
            row.epoch >= answer.epoch ||
            seen.has(row.epoch)
          )
            throw new Error('inconsistent delegation count window');
          seen.add(row.epoch);
          if (row.dreps === null) return [];
          return [
            { epoch: row.epoch, observedAt: row.observed_at, count: row.dreps },
          ];
        })
        .sort((a, b) => a.epoch - b.epoch);
    } catch (error) {
      if (Date.now() >= this.nextWarningAt) {
        this.nextWarningAt = Date.now() + TTL_SECONDS * 1000;
        this.logger.warn(
          `Delegator count gateway data unavailable (${gatewayFailureReason(error)})`,
        );
      }
    }
    // Also cache gaps briefly: do not pin backfills or rolled-back observations.
    await this.cache.set(key, observations, TTL_SECONDS).catch(() => {});
    return observations;
  }
}
