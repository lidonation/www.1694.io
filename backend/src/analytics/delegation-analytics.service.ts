import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { currentChainEpoch } from '../governance/profile-metrics';
import { isoDate } from '../governance-actions/governance-action-freshness';
import { analyticsPeriod } from './analytics-period';
import { DRepAnalyticsService } from './drep-analytics.service';
import { sizePoint, type SizeRow } from './delegation-analytics';
import {
  DELEGATION_EVENTS_SQL,
  DELEGATION_SIZES_SQL,
  STAKED_HISTORY_SQL,
} from './delegation-analytics.sql';
import {
  DELEGATION_SIZE_BANDS,
  type DelegationChangePoint,
  type DelegationAmount,
  type DelegationAnalytics,
  type DelegationSeries,
  type StakedDelegationPoint,
} from './delegation-analytics.types';
import type { EpochPeriod } from './drep-analytics.types';

type Coverage = {
  first_epoch: number | null;
  latest_epoch: number | null;
  updated_at?: Date | string | null;
};
type EventsRead = Coverage & {
  points: DelegationChangePoint[];
  changed: DelegationAmount;
};
type SizeRead = {
  epoch_no: number;
  observed_at: Date | string;
  bands: SizeRow[];
};
function blank<T>(source: string, reason: string): DelegationSeries<T> {
  return {
    source,
    reason,
    status: 'unavailable',
    onRecordFromEpoch: null,
    latestEpoch: null,
    updatedAt: null,
    points: [],
  };
}
function series<T>(
  source: string,
  coverage: Coverage,
  points: T[],
  partial: boolean,
  reason: string | null,
): DelegationSeries<T> {
  return {
    source,
    reason,
    status: partial ? 'partial' : 'complete',
    onRecordFromEpoch: coverage.first_epoch,
    latestEpoch: coverage.latest_epoch,
    updatedAt: isoDate(coverage.updated_at ?? null),
    points,
  };
}
/** Bounds the anonymous event aggregation on the primary database. */
export const DELEGATION_EVENTS_STATEMENT_TIMEOUT_MS = 5_000;
const STAKED =
  'db-sync epoch_stake / vote delegation certificates, stored per epoch';
const EVENTS = 'drep_timeline_event';
const SIZES = 'Reconciled DRep delegator epoch snapshots';

@Injectable()
export class DelegationAnalyticsService {
  private readonly logger = new Logger(DelegationAnalyticsService.name);
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly chain: BlockfrostService,
    private readonly config: ConfigService,
    private readonly dreps: DRepAnalyticsService,
  ) {}

  async getDelegation(
    from?: number,
    to?: number,
  ): Promise<DelegationAnalytics> {
    const chainEpoch = await currentChainEpoch(this.chain);
    if (chainEpoch === null)
      throw new ServiceUnavailableException(
        'The current chain epoch is unavailable.',
      );
    const period = analyticsPeriod(from, to, chainEpoch);
    const [stakedAda, events, sizes, dreps] = await Promise.all([
      this.staked(period),
      this.read(EVENTS, () =>
        this.db.transaction(async (manager) => {
          await manager.query(
            `SET LOCAL statement_timeout = ${DELEGATION_EVENTS_STATEMENT_TIMEOUT_MS}`,
          );
          return manager.query<EventsRead[]>(DELEGATION_EVENTS_SQL, [
            period.from,
            period.to,
            chainEpoch,
          ]);
        }),
      ),
      this.read(SIZES, () =>
        this.db.query<SizeRead[]>(DELEGATION_SIZES_SQL, [chainEpoch]),
      ),
      this.read('delegator counts', () =>
        this.dreps.getDReps(period.from, period.to),
      ),
    ]);
    const coverage = events?.[0] ?? { first_epoch: null, latest_epoch: null };
    let sizeSeries: DelegationAnalytics['sizes'];
    try {
      const points =
        sizes
          ?.filter((r) => r.epoch_no >= period.from && r.epoch_no <= period.to)
          .map((r) => sizePoint(r.epoch_no, r.bands)) ?? [];
      const first = sizes?.[0],
        last = sizes?.at(-1);
      const missing = first
        ? points.length <
          Math.max(0, period.to - Math.max(period.from, first.epoch_no) + 1)
        : true;
      sizeSeries = sizes
        ? series(
            SIZES,
            {
              first_epoch: first?.epoch_no ?? null,
              latest_epoch: last?.epoch_no ?? null,
              updated_at: last?.observed_at,
            },
            points,
            missing,
            missing ? 'epoch_snapshots_missing' : null,
          )
        : blank(SIZES, 'source_unavailable');
    } catch (error) {
      this.sourceFailed(SIZES, error);
      sizeSeries = blank(SIZES, 'invalid_snapshot');
    }
    return {
      period,
      chainEpoch,
      sizeBands: DELEGATION_SIZE_BANDS,
      stakedAda,
      changes: events
        ? series(
            EVENTS,
            coverage,
            events[0]?.points ?? [],
            true,
            'event_history_not_certified_complete',
          )
        : blank(EVENTS, 'source_unavailable'),
      delegators:
        dreps?.delegatingAddresses ??
        blank('DRep delegator reconciliation', 'source_unavailable'),
      sizes: sizeSeries,
      latestSize: sizeSeries.points.find((p) => p.epoch === period.to) ?? null,
      changedInPeriod: events
        ? (events[0]?.changed ?? { addresses: null, lovelace: null })
        : { addresses: null, lovelace: null },
    };
  }
  /** Served only from the stored per-epoch split; requests never read db-sync. */
  private async staked(
    period: EpochPeriod,
  ): Promise<DelegationAnalytics['stakedAda']> {
    const network = this.config.get<string>('CARDANO_NETWORK');
    if (network !== 'mainnet' && network !== 'preview')
      return blank(STAKED, 'network_not_configured');
    const rows = await this.read(STAKED, () =>
      this.db.query<(Coverage & { points: StakedDelegationPoint[] })[]>(
        STAKED_HISTORY_SQL,
        [network, period.from, period.to],
      ),
    );
    const held = rows?.[0];
    if (!held) return blank(STAKED, 'source_unavailable');
    if (held.first_epoch === null)
      return blank(STAKED, 'stake_history_not_synced');
    const start = Math.max(period.from, held.first_epoch);
    const settledEnd = Math.min(period.to, held.latest_epoch ?? period.to);
    let reason: string | null = null;
    if (held.points.length < Math.max(0, settledEnd - start + 1))
      reason = 'epoch_stake_missing';
    else if (period.to > settledEnd) reason = 'latest_epoch_not_settled';
    return series(STAKED, held, held.points, reason !== null, reason);
  }
  private async read<T>(
    source: string,
    work: () => Promise<T>,
  ): Promise<T | null> {
    try {
      return await work();
    } catch (error) {
      this.sourceFailed(source, error);
      return null;
    }
  }
  /** Responses carry only a bounded reason; the cause stays in the server log. */
  private sourceFailed(source: string, error: unknown) {
    const reason = error instanceof Error ? error.message : 'unknown error';
    this.logger.warn(
      `Delegation analytics source unavailable: ${source} (${reason})`,
    );
  }
}
