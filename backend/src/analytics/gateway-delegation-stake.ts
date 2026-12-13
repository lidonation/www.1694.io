import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { requireCurrentTip } from '../blockfrost/gateway-governance';
import {
  CHAIN_CACHE,
  mapBounded,
  type ChainCache,
} from '../governance/gateway-actions';
import { gatewayFailureReason } from '../governance/gateway-failure';
import type {
  DelegationAnalytics,
  StakedDelegationPoint,
} from './delegation-analytics.types';
import type { EpochPeriod } from './drep-analytics.types';

const ROUTE = 'delegation-stake';
const WINDOW = 100;
const TTL_SECONDS = 60;
const SOURCE = 'Cardano gateway / delegation-stake';
const lovelace = z.string().regex(/^\d+$/).max(20);
const rows = z
  .array(
    z.object({
      epoch: z.number().int().nonnegative(),
      observed_at: z.iso.datetime(),
      delegated_to_dreps: lovelace,
      automatic_options: lovelace,
      no_governance_delegation: lovelace,
      total: lovelace,
    }),
  )
  .min(1)
  .max(WINDOW);
type Observation = StakedDelegationPoint & { observedAt: string };

@Injectable()
export class GatewayDelegationStake {
  private readonly logger = new Logger(GatewayDelegationStake.name);
  private readonly pending = new Map<number, Promise<Observation[]>>();
  private nextWarningAt = 0;

  constructor(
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
  ): Promise<DelegationAnalytics['stakedAda'] | null> {
    const network = this.config.get<string>('CARDANO_NETWORK');
    const enabled =
      this.config.get<string>('DELEGATION_STAKE_ENABLED') ??
      (network === 'preview'
        ? this.config.get<string>('PREVIEW_DELEGATION_STAKE_ENABLED')
        : undefined);
    if (!['preview', 'mainnet'].includes(network ?? '') || enabled !== 'true')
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
    const settledEnd = Math.min(period.to, chainEpoch - 1);
    const settledGap =
      observations.filter(({ epoch }) => epoch <= settledEnd).length <
      Math.max(0, settledEnd - period.from + 1);
    return {
      source: SOURCE,
      status: complete ? 'complete' : latest ? 'partial' : 'unavailable',
      // A bounded response cannot certify the first epoch in the whole projection.
      onRecordFromEpoch: null,
      latestEpoch: latest?.epoch ?? null,
      updatedAt: latest?.observedAt ?? null,
      points: observations.map(
        ({ observedAt: _observedAt, ...point }) => point,
      ),
      reason: complete
        ? null
        : settledGap
          ? 'gateway_delegation_stake_gap'
          : 'latest_epoch_not_settled',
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
    const key = `analytics:delegation-stake:v1:${from}`;
    const cached: Observation[] | null = await this.cache
      .get<Observation[]>(key)
      .catch((): null => null);
    if (cached !== null) return cached;
    let observations: Observation[] = [];
    try {
      const to = Math.min(from + WINDOW - 1, 2_147_483_647);
      const answer = requireCurrentTip(
        ROUTE,
        await this.chain.readGatewayGovernance<unknown>(ROUTE, { from, to }),
      );
      const seen = new Set<number>();
      observations = rows
        .parse(answer.data)
        .map((row) => {
          if (
            row.epoch < from ||
            row.epoch > to ||
            row.epoch >= answer.epoch ||
            seen.has(row.epoch) ||
            BigInt(row.total) !==
              BigInt(row.delegated_to_dreps) +
                BigInt(row.automatic_options) +
                BigInt(row.no_governance_delegation)
          )
            throw new Error('inconsistent delegation stake window');
          seen.add(row.epoch);
          return {
            epoch: row.epoch,
            observedAt: row.observed_at,
            delegatedToDReps: row.delegated_to_dreps,
            automaticOptions: row.automatic_options,
            noGovernanceDelegation: row.no_governance_delegation,
            total: row.total,
          };
        })
        .sort((a, b) => a.epoch - b.epoch);
    } catch (error) {
      if (Date.now() >= this.nextWarningAt) {
        this.nextWarningAt = Date.now() + TTL_SECONDS * 1000;
        this.logger.warn(
          `Delegation stake gateway data unavailable (${gatewayFailureReason(error)})`,
        );
      }
    }
    // Also cache gaps briefly: do not pin backfills or rolled-back observations.
    await this.cache.set(key, observations, TTL_SECONDS).catch(() => {});
    return observations;
  }
}
