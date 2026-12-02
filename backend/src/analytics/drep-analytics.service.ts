import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { groupBy } from 'src/common/group-by';
import type { VotingPowerConcentration } from 'src/common/types';
import { currentChainEpoch } from 'src/governance/profile-metrics';
import {
  VOTING_OPTION_IDS,
  isVotingOption,
} from 'src/governance/drep-stake.util';
import { isoDate } from 'src/governance-actions/governance-action-freshness';
import {
  actionTurnout,
  DIRECTORY_COUNT_SQL,
  getConcentration,
  PERIOD_TURNOUT_SQL,
  summarizeTurnout,
  TURNOUT_LOOKBACK_EPOCHS,
  TURNOUT_WINDOW_EPOCHS,
  type ClosedAction,
  type EpochStakeRow,
  type TurnoutVote,
} from 'src/miscellaneous/directory-metrics';
import {
  getVotingPowerLovelace,
  OUTLOOK_STAKE_SQL,
  getStakeFreshness,
  type StakeSnapshotRow,
} from 'src/miscellaneous/governance-outlook';
import { analyticsPeriod } from './analytics-period';
import {
  COUNTS_SQL,
  STAKE_RANGE_SQL,
  TURNOUT_COVERAGE_SQL,
} from './drep-analytics.sql';
import type {
  AnalyticsSeries,
  DRepAnalytics,
  DRepVotingPowerLovelace,
  EpochPeriod,
} from './drep-analytics.types';

type StakeRow = Omit<EpochStakeRow, 'drep_id' | 'active'> & {
  drep_id: string | null;
  active: boolean | null;
  authoritative: boolean;
  split_recorded: boolean;
  concentration_recorded: boolean;
  observed_at: Date;
};
type CountRow = {
  epoch_no: number;
  registered_dreps: number;
  active_dreps: number;
  counts_observed_at: Date;
  delegating_addresses: number | null;
  delegators_observed_at: Date | null;
};
type TurnoutRead = {
  actions: ClosedAction[];
  votes: TurnoutVote[];
  history: EpochStakeRow[];
  coverage?: {
    first_epoch: number | null;
    last_action_epoch: number | null;
    epoch: number | null;
    updated_at: Date | null;
  };
};
type Observation<T> = {
  epoch: number;
  value: T | null;
  at: Date | string | null;
  partial?: boolean;
};
type LiveStake = {
  rows: StakeSnapshotRow[];
  atChainEpoch: boolean;
  updatedAt: Date | string | null;
};

const STAKE_SOURCE = 'DRep epoch stake snapshots';
const COUNTS_SOURCE = 'DRep governance sync';
const ADDRESSES_SOURCE = 'DRep delegator reconciliation';
const VOTES_SOURCE = 'Proposal votes and closing-epoch stake';

function unavailable<T>(source: string): AnalyticsSeries<T> {
  return {
    source,
    status: 'unavailable',
    onRecordFromEpoch: null,
    latestEpoch: null,
    updatedAt: null,
    points: [],
  };
}

function epochSeries<T extends object>(
  source: string,
  observations: Observation<T>[],
  { from, to }: EpochPeriod,
): AnalyticsSeries<T & { epoch: number }> {
  const values = [...observations].sort((a, b) => a.epoch - b.epoch);
  const first = values[0];
  const last = values.at(-1);
  const visible = values.filter(({ epoch }) => epoch >= from && epoch <= to);
  const points = visible.flatMap(({ epoch, value }) =>
    value === null ? [] : [{ epoch, ...value }],
  );
  const expected = first
    ? Math.max(0, to - Math.max(from, first.epoch) + 1)
    : 0;
  return {
    source,
    status:
      points.length < expected || visible.some((v) => v.partial)
        ? 'partial'
        : 'complete',
    onRecordFromEpoch: first?.epoch ?? null,
    latestEpoch: last?.epoch ?? null,
    updatedAt: isoDate(last?.at ?? null),
    points,
  };
}

function stakeMember(row: StakeRow): row is StakeRow & EpochStakeRow {
  return row.drep_id !== null && row.active !== null;
}

function stakeObservations(
  stake: StakeRow[],
  live: LiveStake | null,
  chainEpoch: number,
) {
  const voting: Observation<DRepVotingPowerLovelace>[] = [];
  const concentration: Observation<VotingPowerConcentration>[] = [];
  const registered: Observation<{ count: number }>[] = [];
  const completeMembers: EpochStakeRow[] = [];
  for (const [epoch, rows] of groupBy(
    stake,
    (row) => row.snapshot_epoch_no ?? -1,
  )) {
    const members = rows.filter(stakeMember);
    const {
      observed_at: at,
      authoritative,
      split_recorded,
      concentration_recorded,
    } = rows[0];
    if (authoritative) {
      completeMembers.push(...members);
      registered.push({
        epoch,
        at,
        value: members.length ? { count: members.length } : null,
      });
    }
    const exactLive =
      epoch === chainEpoch && live !== null && live.atChainEpoch;
    const represented = exactLive
      ? live.rows
      : members.filter((m) => m.active || isVotingOption(m.drep_id));
    const observedAt = exactLive ? live.updatedAt : at;
    const partial = !authoritative || exactLive;
    const hasBothOptions = [...VOTING_OPTION_IDS].every((id) =>
      represented.some((m) => m.drep_id === id),
    );
    const validAmounts = represented.every(
      (m) => m.amount_lovelace !== null && /^\d+$/.test(m.amount_lovelace),
    );
    // Partial legacy rows can establish coverage without establishing a complete split.
    if (split_recorded || (exactLive && hasBothOptions))
      voting.push({
        epoch,
        at: observedAt,
        partial,
        value:
          hasBothOptions && validAmounts
            ? getVotingPowerLovelace(represented)
            : null,
      });
    const rankable = authoritative
      ? members.length > 0
      : represented.some((m) => !isVotingOption(m.drep_id));
    if (concentration_recorded || exactLive)
      concentration.push({
        epoch,
        at: observedAt,
        partial,
        value: rankable && validAmounts ? getConcentration(represented) : null,
      });
  }
  return { voting, concentration, registered, completeMembers };
}

function turnoutSeries(
  turnout: TurnoutRead | null,
  completeMembers: EpochStakeRow[],
  live: StakeSnapshotRow[],
  period: EpochPeriod,
  chainEpoch: number,
): DRepAnalytics['turnout'] {
  const series: DRepAnalytics['turnout'] = {
    ...unavailable(VOTES_SOURCE),
    rollingAverage: [],
  };
  if (!turnout) return series;
  const currentFrom = chainEpoch - TURNOUT_LOOKBACK_EPOCHS;
  // Keep directory parity for the current window; older actions may use a verified archive.
  const historical = completeMembers.filter(
    (row) => (row.snapshot_epoch_no ?? Infinity) < currentFrom,
  );
  const archiveEpochs = new Set(historical.map((row) => row.snapshot_epoch_no));
  const history = [
    ...turnout.history.filter(
      (row) => !archiveEpochs.has(row.snapshot_epoch_no),
    ),
    ...historical,
  ];
  const observations = actionTurnout(
    turnout.actions,
    turnout.votes,
    history,
    live,
    currentFrom,
  ).sort(
    (a, b) =>
      a.closedEpoch - b.closedEpoch || a.actionId.localeCompare(b.actionId),
  );
  const byEpoch = groupBy(observations, (point) => point.closedEpoch);
  const first = turnout.coverage?.first_epoch ?? null;
  const last = turnout.coverage?.epoch ?? null;
  for (
    let epoch = Math.max(period.from, first ?? Infinity);
    epoch <= period.to;
    epoch++
  ) {
    if (epoch > (last ?? -1) && !byEpoch.has(epoch) && epoch !== chainEpoch)
      continue;
    const window = Array.from(
      { length: TURNOUT_WINDOW_EPOCHS },
      (_, offset) => byEpoch.get(epoch - offset) ?? [],
    ).flat();
    series.rollingAverage.push({ epoch, ...summarizeTurnout(window) });
  }
  series.points = observations
    .filter((point) => point.closedEpoch >= period.from)
    .map(({ actionId, closedEpoch, percentage, denominator }) => ({
      actionId,
      closedEpoch,
      percentage,
      denominator,
    }));
  series.onRecordFromEpoch = first;
  const lastAction = turnout.coverage?.last_action_epoch ?? null;
  series.latestEpoch =
    last === null || lastAction === null
      ? (last ?? lastAction)
      : Math.max(last, lastAction);
  series.updatedAt = isoDate(turnout.coverage?.updated_at ?? null);
  const recordedThroughPeriod =
    last !== null &&
    last >= period.to &&
    observations.every(
      (point) =>
        point.percentage !== null && point.denominator === 'epoch_snapshot',
    );
  const beforeRecord = first !== null && period.to < first;
  series.status =
    recordedThroughPeriod || beforeRecord ? 'complete' : 'partial';
  return series;
}

@Injectable()
export class DRepAnalyticsService {
  private readonly logger = new Logger(DRepAnalyticsService.name);

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly chain: BlockfrostService,
    private readonly config: ConfigService,
  ) {}

  async getDReps(from: unknown, to: unknown): Promise<DRepAnalytics> {
    const chainEpoch = await currentChainEpoch(this.chain);
    if (chainEpoch === null)
      throw new ServiceUnavailableException(
        'The current chain epoch is unavailable.',
      );
    const period = analyticsPeriod(from, to, chainEpoch);
    const windowFrom = Math.max(0, period.from - TURNOUT_LOOKBACK_EPOCHS);
    const [live, stake, counts, turnout] = await Promise.all([
      period.to >= chainEpoch - TURNOUT_LOOKBACK_EPOCHS
        ? this.read('current DRep stake', () => this.readLiveStake(chainEpoch))
        : null,
      this.read(STAKE_SOURCE, () =>
        this.db.query<StakeRow[]>(STAKE_RANGE_SQL, [
          windowFrom,
          period.to,
          chainEpoch,
          this.config.get<string>('CARDANO_NETWORK') ?? null,
        ]),
      ),
      this.read(COUNTS_SOURCE, () => this.readCounts(period, chainEpoch)),
      this.read(VOTES_SOURCE, () =>
        this.readTurnout(period.to, windowFrom, chainEpoch),
      ),
    ]);
    const { voting, concentration, registered, completeMembers } =
      stakeObservations(stake ?? [], live, chainEpoch);
    const registeredByEpoch = new Map(
      registered.map((point) => [point.epoch, point]),
    );
    for (const row of counts ?? [])
      registeredByEpoch.set(row.epoch_no, {
        epoch: row.epoch_no,
        at: row.counts_observed_at,
        value: { count: row.registered_dreps },
      });
    return {
      period,
      chainEpoch,
      votingPower: stake
        ? epochSeries(STAKE_SOURCE, voting, period)
        : unavailable(STAKE_SOURCE),
      concentration: stake
        ? epochSeries(STAKE_SOURCE, concentration, period)
        : unavailable(STAKE_SOURCE),
      registeredDReps:
        stake || counts
          ? epochSeries(
              `${STAKE_SOURCE}; ${COUNTS_SOURCE}`,
              [...registeredByEpoch.values()],
              period,
            )
          : unavailable(COUNTS_SOURCE),
      activeDReps: counts
        ? epochSeries(
            COUNTS_SOURCE,
            counts.map((r) => ({
              epoch: r.epoch_no,
              at: r.counts_observed_at,
              value: { count: r.active_dreps },
            })),
            period,
          )
        : unavailable(COUNTS_SOURCE),
      delegatingAddresses: counts
        ? epochSeries(
            ADDRESSES_SOURCE,
            counts.flatMap((r) =>
              r.delegating_addresses === null
                ? []
                : [
                    {
                      epoch: r.epoch_no,
                      at: r.delegators_observed_at,
                      value: { count: r.delegating_addresses },
                    },
                  ],
            ),
            period,
          )
        : unavailable(ADDRESSES_SOURCE),
      turnout: turnoutSeries(
        turnout,
        completeMembers,
        live?.rows ?? [],
        period,
        chainEpoch,
      ),
    };
  }

  private async readLiveStake(chainEpoch: number): Promise<LiveStake> {
    const rows = await this.db.query<StakeSnapshotRow[]>(OUTLOOK_STAKE_SQL, [
      [...VOTING_OPTION_IDS],
    ]);
    const freshness = getStakeFreshness(rows);
    return {
      rows,
      atChainEpoch:
        freshness.epoch === chainEpoch &&
        rows.every((row) => (row.snapshot_epoch_no ?? -1) <= chainEpoch),
      updatedAt: freshness.updatedAt ?? null,
    };
  }

  /** While the current epoch is open, its recorded counts follow the directory's live counts. */
  private async readCounts(
    period: EpochPeriod,
    chainEpoch: number,
  ): Promise<CountRow[]> {
    const rows = await this.db.query<CountRow[]>(COUNTS_SQL, [chainEpoch]);
    const recorded = rows.at(-1);
    if (period.to !== chainEpoch || recorded?.epoch_no !== chainEpoch)
      return rows;
    const current = await this.read('current directory counts', () =>
      this.directoryCounts(),
    );
    if (!current) return rows;
    return [
      ...rows.slice(0, -1),
      {
        ...recorded,
        registered_dreps: current.registered,
        active_dreps: current.active,
        delegating_addresses:
          recorded.delegating_addresses === null
            ? null
            : current.delegatingAddresses,
      },
    ];
  }

  private async directoryCounts() {
    const count = async (sql: string) => {
      const [row] = await this.db.query<{ count: string }[]>(sql);
      return Number(row?.count ?? 0);
    };
    const [registered, active, delegatingAddresses] = await Promise.all([
      count(DIRECTORY_COUNT_SQL.registered),
      count(DIRECTORY_COUNT_SQL.active),
      count(DIRECTORY_COUNT_SQL.delegatingAddresses),
    ]);
    return { registered, active, delegatingAddresses };
  }

  private async readTurnout(
    to: number,
    windowFrom: number,
    chainEpoch: number,
  ): Promise<TurnoutRead> {
    const params = [to, windowFrom];
    const [actions, votes, history, [coverage]] = await Promise.all([
      this.db.query<ClosedAction[]>(PERIOD_TURNOUT_SQL.actions, params),
      this.db.query<TurnoutVote[]>(PERIOD_TURNOUT_SQL.votes, params),
      this.db.query<EpochStakeRow[]>(PERIOD_TURNOUT_SQL.stake, params),
      this.db.query<NonNullable<TurnoutRead['coverage']>[]>(
        TURNOUT_COVERAGE_SQL,
        [chainEpoch],
      ),
    ]);
    return { actions, votes, history, coverage };
  }

  private async read<T>(
    source: string,
    query: () => Promise<T>,
  ): Promise<T | null> {
    try {
      return await query();
    } catch (error) {
      this.logger.warn(
        `DRep analytics source unavailable: ${source} (${error instanceof Error ? error.message : String(error)})`,
      );
      return null;
    }
  }
}
