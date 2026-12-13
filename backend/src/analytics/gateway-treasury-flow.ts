import { Inject, Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import {
  GatewayGovernanceUnavailable,
  requireCurrentTip,
} from '../blockfrost/gateway-governance';
import { CHAIN_CACHE, type ChainCache } from '../governance/gateway-actions';
import { gatewayFailureReason } from '../governance/gateway-failure';
import type { TreasuryAnalytics } from './analytics.types';

const ROUTE = 'treasury/flow';
const SOURCE = 'Cardano gateway / treasury flow';
const WINDOW = 10;
const TTL = 60;
const lovelace = z.string().regex(/^\d{1,20}$/);
const rowSchema = z.object({
  epoch: z.number().int().nonnegative(),
  from_fees: lovelace.nullable(),
  from_reserves: lovelace.nullable(),
  donations: lovelace,
  pot_transfers: z.string().regex(/^-?\d{1,20}$/),
  paid: lovelace,
  unpaid: lovelace,
  legacy_treasury_rewards: lovelace,
  complete: z.boolean(),
});
type Observation = z.infer<typeof rowSchema> & { readAt: string };
type Window = { points: Observation[]; failed?: true };
type FlowParts = Pick<TreasuryAnalytics, 'income' | 'out'>;

@Injectable()
export class GatewayTreasuryFlow {
  private readonly logger = new Logger(GatewayTreasuryFlow.name);
  private readonly pending = new Map<number, Promise<Window>>();
  private disabledUntil = 0;
  private nextWarningAt = 0;

  constructor(
    @Inject(BlockfrostService) private readonly chain: BlockfrostService,
    @Inject(CHAIN_CACHE) private readonly cache: ChainCache,
  ) {}

  async read(from: number, to: number, chainEpoch: number): Promise<FlowParts> {
    const closedTo = Math.min(to, chainEpoch - 1);
    const points: Observation[] = [];
    if (closedTo >= from && Date.now() >= this.disabledUntil) {
      const windows: number[] = [];
      for (
        let start = Math.floor(closedTo / WINDOW) * WINDOW;
        start + WINDOW > from;
        start -= WINDOW
      )
        windows.push(start);
      // Probe the newest window first. An older gateway should not get a
      // request for every window before we find out the route is unavailable.
      const newest = await this.readWindow(windows[0]);
      points.push(...newest.points);
      if (!newest.failed) {
        for (let i = 1; i < windows.length; i += 2) {
          const batch = await Promise.all(
            windows.slice(i, i + 2).map((start) => this.readWindow(start)),
          );
          points.push(...batch.flatMap((window) => window.points));
          if (batch.some((window) => window.failed)) break;
        }
      }
    }
    const held = points
      .filter(({ epoch }) => epoch >= from && epoch <= closedTo)
      .sort((a, b) => a.epoch - b.epoch);
    const last = held.at(-1);
    const source = {
      name: SOURCE,
      latestEpoch: last?.epoch ?? null,
      readAt: last?.readAt ?? null,
      readAtKind: last ? ('record_update' as const) : null,
    };
    const reasons = [
      ...(closedTo < to ? ['current_epoch_not_closed'] : []),
      ...(held.length < Math.max(0, closedTo - from + 1)
        ? [last ? 'history_gap' : 'source_unavailable']
        : []),
    ];
    const part = <T>(data: T, reasons: string[]) => {
      let status: TreasuryAnalytics['income']['status'] = 'unavailable';
      if (last) status = reasons.length ? 'partial' : 'complete';
      return {
        data: last ? data : null,
        status,
        source,
        // A period read can't establish the first epoch in the source.
        onRecordFrom: null,
        reasons,
      };
    };
    return {
      income: part(
        held.map((row) => ({
          epoch: row.epoch,
          fromFees: row.from_fees,
          fromReserves: row.from_reserves,
          derived: row.complete,
          donations: row.donations,
          potTransfers: row.pot_transfers,
          complete: row.complete,
        })),
        [
          ...reasons,
          ...(held.some((row) => !row.complete) ? ['income_unreconciled'] : []),
        ],
      ),
      out: part(
        held.map((row) => ({
          epoch: row.epoch,
          paid: row.paid,
          unpaid: row.unpaid,
          legacyTreasuryRewards: row.legacy_treasury_rewards,
          // Proposal lifecycle counts are tracked separately and are not payouts.
          enacted: null,
        })),
        reasons,
      ),
    };
  }

  private readWindow(from: number): Promise<Window> {
    const existing = this.pending.get(from);
    if (existing !== undefined) return existing;
    const read = this.loadWindow(from).finally(() => this.pending.delete(from));
    this.pending.set(from, read);
    return read;
  }

  private async loadWindow(from: number): Promise<Window> {
    const key = `analytics:treasury-flow:v2:${from}`;
    const cached = await this.cache.get<Window>(key).catch((): null => null);
    if (cached) return cached;
    let window: Window;
    try {
      const to = Math.min(from + WINDOW - 1, 2_147_483_647);
      const answer = requireCurrentTip(
        ROUTE,
        await this.chain.readGatewayGovernance<unknown>(ROUTE, { from, to }),
      );
      const readAt = new Date(answer.updated_at).toISOString();
      const seen = new Set<number>();
      const points = z
        .array(rowSchema)
        .max(WINDOW)
        .parse(answer.data)
        .map((row) => {
          if (
            row.epoch < from ||
            row.epoch > to ||
            row.epoch >= answer.epoch ||
            seen.has(row.epoch) ||
            !(
              (row.complete &&
                row.from_fees !== null &&
                row.from_reserves !== null) ||
              (!row.complete &&
                row.from_fees === null &&
                row.from_reserves === null)
            )
          )
            throw new Error('inconsistent treasury flow window');
          seen.add(row.epoch);
          return { ...row, readAt };
        });
      window = { points };
    } catch (error) {
      if (Date.now() >= this.nextWarningAt) {
        this.nextWarningAt = Date.now() + TTL * 1000;
        this.logger.warn(
          `Treasury flow gateway data unavailable (${gatewayFailureReason(error)})`,
        );
      }
      if (
        error instanceof GatewayGovernanceUnavailable &&
        (error.status === 404 || error.code === 'route_disabled')
      ) {
        this.disabledUntil = Date.now() + TTL * 1000;
        return { points: [], failed: true };
      }
      window = { points: [], failed: true };
    }
    // Never permanently cache a gap or a recently closed epoch.
    await this.cache.set(key, window, TTL).catch(() => {});
    return window;
  }
}
