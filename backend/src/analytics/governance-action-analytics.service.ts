import {
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { actionStatus, GatewayActions } from '../governance/gateway-actions';
import { gatewayFailureReason } from '../governance/gateway-failure';
import { publicActionType } from '../governance-actions/action-record';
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
import { ACTIONS_ON_RECORD_FROM, GatewayTreasury } from './gateway-treasury';
import { clampedPeriod, MAX_PERIOD_EPOCHS } from './analytics-period';

interface ActionRow {
  id: string;
  type: GovernanceActionType | null;
  submission_epoch: number | null;
  ratified_epoch: number | null;
  enacted_epoch: number | null;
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
const TYPES = Object.keys(governanceActionTypes) as GovernanceActionType[];
const ACTION_SOURCE = 'Cardano gateway / proposals';
const DEPOSIT_SOURCE = 'Cardano gateway / treasury';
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
    readAtKind: 'record_update',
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
  private actionFailureLogged = false;

  constructor(
    @Inject(ConfigService) private readonly config: ConfigService,
    @Inject(GatewayActions) private readonly gateway: GatewayActions,
    @Inject(GatewayTreasury) private readonly treasury: GatewayTreasury,
  ) {}

  async getActions(query: TreasuryQuery): Promise<GovernanceActionAnalytics> {
    const network = this.config.get<string>('CARDANO_NETWORK');
    if (network !== 'mainnet' && network !== 'preview')
      throw new ServiceUnavailableException(
        'Governance analytics is not configured for this network',
      );
    const [chainEpoch, ledger] = await Promise.all([
      this.treasury.tip(),
      this.gateway
        .listActions()
        .then((value) => {
          this.actionFailureLogged = false;
          return value;
        })
        .catch((error: unknown) => {
          if (!this.actionFailureLogged) {
            this.actionFailureLogged = true;
            this.logger.warn(
              `Governance action analytics unavailable (${gatewayFailureReason(error)})`,
            );
          }
          return null;
        }),
    ]);
    const horizon = chainEpoch ?? ledger?.epoch;
    if (horizon === undefined)
      throw new ServiceUnavailableException(
        'The current epoch and gateway proposals are unavailable',
      );
    const period = clampedPeriod(query, horizon, MAX_PERIOD_EPOCHS);
    const { from, to } = period;
    const first = Math.max(ACTIONS_ON_RECORD_FROM, from);
    const now = ledger ? Math.min(horizon, ledger.epoch) : null;
    const through = now === null ? null : Math.min(to, now);
    const sourceInfo = ledger
      ? { latest_epoch: ledger.epoch, read_at: ledger.updatedAt }
      : null;
    const eligible =
      ledger?.actions.filter(
        (a) =>
          a.submitted_epoch === null ||
          (a.submitted_epoch >= ACTIONS_ON_RECORD_FROM &&
            a.submitted_epoch <= now),
      ) ?? [];
    const actionRows = eligible.map((a): ActionRow => {
      const closing = [
        a.ratified_epoch,
        a.enacted_epoch,
        a.expired_epoch,
        a.dropped_epoch,
        a.expiration === null ? null : a.expiration + 1,
      ].filter((epoch): epoch is number => epoch !== null);
      return {
        id: a.id,
        type: publicActionType.get(a.governance_type) ?? null,
        submission_epoch: a.submitted_epoch,
        ratified_epoch: a.ratified_epoch,
        enacted_epoch: a.enacted_epoch,
        status: actionStatus(a, through, true),
        status_now: actionStatus(a, now, true),
        closed_epoch: closing.length === 0 ? null : Math.min(...closing),
      };
    });
    const known =
      sourceInfo !== null &&
      isoDate(sourceInfo.read_at) !== null &&
      actionRows.every(
        (a) =>
          a.type !== null &&
          a.submission_epoch !== null &&
          (a.enacted_epoch === null ||
            (a.type !== 'info' &&
              a.ratified_epoch !== null &&
              a.submission_epoch <= a.ratified_epoch &&
              a.ratified_epoch <= a.enacted_epoch)),
      );
    const voting: Snapshot['voting'] = [];
    if (known && through !== null) {
      const changes = new Map<number, number>();
      for (const action of actionRows) {
        if (action.submission_epoch === null) continue;
        const start = Math.max(action.submission_epoch, first);
        const close = Math.min(action.closed_epoch ?? through + 1, through + 1);
        if (start >= close) continue;
        changes.set(start, (changes.get(start) ?? 0) + 1);
        changes.set(close, (changes.get(close) ?? 0) - 1);
      }
      let count = 0;
      for (let epoch = first; epoch <= through; epoch++) {
        count += changes.get(epoch) ?? 0;
        voting.push({ epoch, count });
      }
    }
    const actionReasons: string[] = [];
    if (!ledger) actionReasons.push('gateway_proposals_unavailable');
    else if (!known) actionReasons.push('proposal_facts_incomplete');
    else if (through < to) actionReasons.push('proposals_behind');
    const actions = part(
      source(ACTION_SOURCE, sourceInfo),
      known && through !== null && through >= from
        ? actionData(
            {
              ...sourceInfo,
              now_epoch: now,
              through_epoch: through,
              actions: actionRows,
              voting,
            },
            from,
          )
        : null,
      actionReasons,
    );
    const deposits = await this.treasury.read(first, to);
    const newest = deposits.reduce<(typeof deposits)[number] | null>(
      (latest, p) =>
        !latest || Date.parse(p.updatedAt) > Date.parse(latest.updatedAt)
          ? p
          : latest,
      null,
    );
    const depositSource = source(
      DEPOSIT_SOURCE,
      newest
        ? { latest_epoch: newest.tipEpoch, read_at: newest.updatedAt }
        : null,
    );
    const depositReasons: string[] = [];
    if (first <= to) {
      if (deposits.length === 0)
        depositReasons.push('deposit_history_unavailable');
      else if (deposits.length < to - first + 1)
        depositReasons.push('deposit_history_gap');
    }
    const depositData = deposits.map(({ epoch, amount }) => ({
      epoch,
      amount,
    }));
    const depositPart = part(
      depositSource,
      first <= to && deposits.length === 0 ? null : depositData,
      depositReasons,
    );
    if (actions.data === null && depositPart.data === null)
      throw new ServiceUnavailableException(
        'Governance action analytics are unavailable',
      );
    return {
      network,
      chainEpoch,
      period: {
        ...period,
        horizonSource: chainEpoch === null ? 'proposals_sync' : 'chain',
      },
      actions,
      depositsLocked: depositPart,
    };
  }
}
