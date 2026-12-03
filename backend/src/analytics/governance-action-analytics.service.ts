import {
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { cachedChainEpoch } from '../governance/profile-metrics';
import { isoDate } from '../governance-actions/governance-action-freshness';
import {
  governanceActionTypes,
  type GovernanceActionStatus,
  type GovernanceActionType,
} from '../governance-actions/governance-actions.schemas';
import type { AnalyticsPart, AnalyticsSource } from './analytics.types';
import type { TreasuryQuery } from './analytics.schemas';
import type {
  ActionTiming,
  ActionTimingMedian,
  GovernanceActionAnalytics,
  GovernanceActionData,
} from './governance-action-analytics.types';
import {
  ACTIONS_ON_RECORD_FROM,
  ACTION_ANALYTICS_SQL,
  ACTION_DEPOSITS_SQL,
} from './governance-action-analytics.sql';
import { clampedPeriod, MAX_PERIOD_EPOCHS } from './analytics-period';

interface ActionRow {
  id: string;
  type: GovernanceActionType | null;
  submission_epoch: number | null;
  ratified_epoch: number | null;
  enacted_epoch: number | null;
  facts_version: number;
  status: GovernanceActionStatus;
  status_now: GovernanceActionStatus;
  closed_epoch: number | null;
}
interface Snapshot {
  latest_epoch: number | null;
  read_at: string | null;
  now_epoch: number | null;
  through_epoch: number | null;
  actions: ActionRow[];
  voting: { epoch: number; count: number }[];
}
interface DepositSnapshot {
  latest_epoch: number | null;
  read_at: string | null;
  points: { epoch: number; amount: string }[];
}
const TYPES = Object.keys(governanceActionTypes) as GovernanceActionType[];
const ACTION_SOURCE = 'proposals / governance sync';
const DEPOSIT_SOURCE = 'db-sync / treasury history';
function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}
function medians(rows: ActionTiming[]): ActionTimingMedian {
  return {
    count: rows.length,
    epochsToRatification: median(rows.map((r) => r.epochsToRatification)),
    epochsToEnactment: median(rows.map((r) => r.epochsToEnactment)),
  };
}
function source(
  name: string,
  row: { latest_epoch: number | null; read_at: string | null } | null,
): AnalyticsSource {
  return {
    name,
    latestEpoch: row?.latest_epoch ?? null,
    readAt: isoDate(row?.read_at ?? null),
    readAtKind: 'successful_sync',
  };
}
function part<T>(
  source: AnalyticsSource,
  data: T | null,
  reasons: string[] = [],
): AnalyticsPart<T> {
  let status: AnalyticsPart<T>['status'] = 'complete';
  if (data === null) status = 'unavailable';
  else if (reasons.length) status = 'partial';
  return {
    source,
    onRecordFrom: ACTIONS_ON_RECORD_FROM,
    data,
    reasons,
    status,
  };
}
function actionData(s: Snapshot, from: number): GovernanceActionData {
  const through = s.through_epoch;
  const rows = s.actions;
  const cohort = rows.filter(
    (p) => p.submission_epoch >= from && p.submission_epoch <= through,
  );
  const timings: ActionTiming[] = rows
    .filter(
      (p) =>
        p.type !== 'info' &&
        p.enacted_epoch !== null &&
        p.enacted_epoch >= Math.max(ACTIONS_ON_RECORD_FROM, from) &&
        p.enacted_epoch <= through,
    )
    .map((p) => ({
      actionId: p.id,
      type: p.type,
      submittedEpoch: p.submission_epoch,
      ratifiedEpoch: p.ratified_epoch,
      enactedEpoch: p.enacted_epoch,
      epochsToRatification: p.ratified_epoch - p.submission_epoch,
      epochsToEnactment: p.enacted_epoch - p.submission_epoch,
    }));
  const counts = new Map<string, number>();
  for (const p of cohort) {
    const key = `${p.submission_epoch}:${p.type}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const submitted: GovernanceActionData['submitted'] = [];
  for (
    let epoch = Math.max(ACTIONS_ON_RECORD_FROM, from);
    epoch <= through;
    epoch++
  )
    submitted.push({
      epoch,
      types: TYPES.map((type) => ({
        type,
        count: counts.get(`${epoch}:${type}`) ?? 0,
      })),
    });
  const outcomes = TYPES.map((type) => {
    const matching = cohort.filter((p) => p.type === type);
    const count = (status: GovernanceActionStatus) =>
      matching.filter((p) => p.status === status).length;
    return {
      type,
      submitted: matching.length,
      enacted: count('enacted'),
      expired: count('expired'),
      dropped: count('dropped'),
      live: count('voting') + count('ratified'),
    };
  });
  const overall = medians(timings);
  return {
    throughEpoch: through,
    submitted,
    outcomes,
    inVoting: s.voting,
    timing: {
      actions: timings,
      overall,
      byType: TYPES.map((type) => ({
        ...medians(timings.filter((p) => p.type === type)),
        type,
        canEnact: type !== 'info',
      })),
    },
    keyFigures: {
      submittedInPeriod: cohort.length,
      submittedSince507: rows.length,
      inVotingNow: rows.filter((p) => p.status_now === 'voting').length,
      treasuryWithdrawalsInVotingNow: rows.filter(
        (p) => p.status_now === 'voting' && p.type === 'treasury-withdrawal',
      ).length,
      nowEpoch: s.now_epoch,
      enactedInPeriod: timings.length,
      votingClosedInPeriod: rows.filter(
        (p) =>
          p.closed_epoch !== null &&
          p.closed_epoch >= Math.max(from, ACTIONS_ON_RECORD_FROM) &&
          p.closed_epoch <= through,
      ).length,
      medianEpochsToEnactment: overall.epochsToEnactment,
    },
  };
}
@Injectable()
export class GovernanceActionAnalyticsService {
  private readonly logger = new Logger(GovernanceActionAnalyticsService.name);
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    @Inject(ConfigService) private readonly config: ConfigService,
    @Inject(BlockfrostService) private readonly chain: BlockfrostService,
  ) {}

  async getActions(query: TreasuryQuery): Promise<GovernanceActionAnalytics> {
    const network = this.config.get<string>('CARDANO_NETWORK');
    if (network !== 'mainnet' && network !== 'preview')
      throw new ServiceUnavailableException(
        'Governance analytics is not configured for this network',
      );
    const chainEpoch = await cachedChainEpoch(this.chain);
    const snapshot = await this.read<Snapshot>(
      ACTION_ANALYTICS_SQL,
      [query.from ?? null, query.to ?? null, chainEpoch],
      ACTION_SOURCE,
    );
    const horizon = chainEpoch ?? snapshot?.latest_epoch;
    if (horizon === null || horizon === undefined)
      throw new ServiceUnavailableException(
        'The current epoch and proposal sync are unavailable',
      );
    const period = clampedPeriod(query, horizon, MAX_PERIOD_EPOCHS);
    const { from, to } = period;
    const receipt =
      snapshot?.latest_epoch !== null &&
      snapshot?.latest_epoch !== undefined &&
      isoDate(snapshot.read_at) !== null;
    const known =
      receipt &&
      snapshot.actions.every(
        (p) =>
          p.facts_version >= 1 &&
          p.submission_epoch !== null &&
          p.type !== null &&
          (p.enacted_epoch === null ||
            (p.type !== 'info' &&
              p.ratified_epoch !== null &&
              p.submission_epoch <= p.ratified_epoch &&
              p.ratified_epoch <= p.enacted_epoch)),
      );
    const actionReasons: string[] = [];
    if (!receipt) actionReasons.push('proposals_sync_unavailable');
    else if (!known) actionReasons.push('proposal_facts_incomplete');
    else if (to > snapshot.through_epoch)
      actionReasons.push('proposals_behind');
    const actions = part(
      source(ACTION_SOURCE, snapshot),
      known ? actionData(snapshot, from) : null,
      actionReasons,
    );
    const deposits = await this.read<DepositSnapshot>(
      ACTION_DEPOSITS_SQL,
      [network, from, to],
      DEPOSIT_SOURCE,
    );
    const hasDeposits =
      deposits?.latest_epoch !== null &&
      deposits?.latest_epoch !== undefined &&
      isoDate(deposits.read_at) !== null;
    const depositReasons: string[] = [];
    if (!hasDeposits) depositReasons.push('deposit_history_unavailable');
    else {
      if (deposits.latest_epoch < to)
        depositReasons.push('deposit_history_behind');
      if (
        deposits.points.length !==
        Math.max(
          0,
          Math.min(to, deposits.latest_epoch) -
            Math.max(ACTIONS_ON_RECORD_FROM, from) +
            1,
        )
      )
        depositReasons.push('deposit_history_gap');
    }
    return {
      network,
      chainEpoch,
      period: {
        ...period,
        horizonSource: chainEpoch === null ? 'proposals_sync' : 'chain',
      },
      actions,
      depositsLocked: part(
        source(DEPOSIT_SOURCE, deposits),
        hasDeposits ? deposits.points : null,
        depositReasons,
      ),
    };
  }
  private async read<T>(
    sql: string,
    params: unknown[],
    name: string,
  ): Promise<T | null> {
    try {
      return (await this.db.query<T[]>(sql, params))[0] ?? null;
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown error';
      this.logger.warn(
        `Governance action analytics source ${name} failed: ${reason}`,
      );
      return null;
    }
  }
}
