import { BadRequestException, Controller } from '@nestjs/common';
import { analyticsPeriod } from 'src/analytics/analytics-period';
import type { AnalyticsPart } from 'src/analytics/analytics.types';
import { DelegationAnalyticsService } from 'src/analytics/delegation-analytics.service';
import {
  DELEGATION_SIZE_BANDS,
  type DelegationAmount,
} from 'src/analytics/delegation-analytics.types';
import { DRepAnalyticsService } from 'src/analytics/drep-analytics.service';
import type {
  AnalyticsSeries,
  DRepTurnoutSeries,
  EpochPeriod,
} from 'src/analytics/drep-analytics.types';
import { ACTIONS_ON_RECORD_FROM } from 'src/analytics/gateway-treasury';
import { GovernanceActionAnalyticsService } from 'src/analytics/governance-action-analytics.service';
import { VotingBodiesAnalyticsService } from 'src/analytics/voting-bodies-analytics.service';
import type {
  BodyActionPoint,
  CommitteePoint,
} from 'src/analytics/voting-bodies-analytics.types';
import { isoDate } from 'src/governance-actions/governance-action-freshness';
import { publicActionType } from 'src/governance-actions/governance-actions.schemas';
import { GatewayActions } from 'src/governance/gateway-actions';
import { GovernanceService } from 'src/governance/governance.service';
import {
  getDelegationAnalytics,
  getDRepAnalytics,
  getGovernanceActionAnalytics,
  getVotingBodyAnalytics,
  MAX_ANALYTICS_EPOCHS,
} from './analytics.routes';
import type { RouteAnswer, RouteInput } from './contract';
import { Input, PublicRoute } from './public-route';
import { gatewayFreshness } from './strict-gateway';

type PeriodInput = RouteInput<typeof getDelegationAnalytics>;

@Controller()
export class PublicAnalyticsController {
  constructor(
    private readonly delegationFigures: DelegationAnalyticsService,
    private readonly drepFigures: DRepAnalyticsService,
    private readonly bodyFigures: VotingBodiesAnalyticsService,
    private readonly actionFigures: GovernanceActionAnalyticsService,
    private readonly gateway: GatewayActions,
    private readonly governance: GovernanceService,
  ) {}

  @PublicRoute(getDelegationAnalytics)
  async delegation(
    @Input() input: PeriodInput,
  ): Promise<RouteAnswer<typeof getDelegationAnalytics>> {
    const { period, freshness } = await this.start(input);
    const { delegators, stakedAda, changes, sizes } =
      await this.delegationFigures.getDelegation(period.from, period.to);
    return {
      data: {
        period,
        delegators: perEpoch(period, delegators, (point) => ({
          delegators: point?.count ?? null,
        })),
        delegated: perEpoch(period, stakedAda, (point) => ({
          toDRepsLovelace: point?.delegatedToDReps ?? null,
          toAutomaticOptionsLovelace: point?.automaticOptions ?? null,
          notDelegatedLovelace: point?.noGovernanceDelegation ?? null,
          totalLovelace: point?.total ?? null,
        })),
        changes: perEpoch(period, changes, (point) => ({
          first: amountOf(point?.first),
          changed: amountOf(point?.changed),
          removed: amountOf(point?.removed),
        })),
        sizes: perEpoch(period, sizes, (point) => ({
          bands:
            point?.bands.map((band, i) => ({
              fromLovelace: DELEGATION_SIZE_BANDS[i].lowerLovelace,
              belowLovelace: DELEGATION_SIZE_BANDS[i].upperLovelace,
              delegators: band.addresses,
              lovelace: band.lovelace,
              delegatorsPercent: band.delegatorShare,
              lovelacePercent: band.lovelaceShare,
            })) ?? null,
        })),
      },
      freshness,
    };
  }

  @PublicRoute(getDRepAnalytics)
  async dreps(
    @Input() input: PeriodInput,
  ): Promise<RouteAnswer<typeof getDRepAnalytics>> {
    const { period, freshness } = await this.start(input);
    const figures = await this.drepFigures.getDReps(period.from, period.to);
    // A period before the record has no figures, so the reader gives no start either.
    const onRecord = <P>(series: AnalyticsSeries<P>) => ({
      ...series,
      onRecordFromEpoch: ACTIONS_ON_RECORD_FROM,
    });
    return {
      data: {
        period,
        votingPower: perEpoch(
          period,
          onRecord(figures.votingPower),
          (point) => ({
            toDRepsLovelace: point?.delegatedToDReps ?? null,
            alwaysAbstainLovelace: point?.alwaysAbstain ?? null,
            alwaysNoConfidenceLovelace: point?.alwaysNoConfidence ?? null,
            totalLovelace: point?.total ?? null,
          }),
        ),
        registeredPower: perEpoch(
          period,
          onRecord(figures.registeredStake),
          (point) => ({
            lovelace: point?.lovelace ?? null,
          }),
        ),
        registeredDReps: perEpoch(
          period,
          onRecord(figures.registeredDReps),
          (point) => ({
            dreps: point?.count ?? null,
          }),
        ),
        activeDReps: perEpoch(
          period,
          onRecord(figures.activeDReps),
          (point) => ({
            dreps: point?.count ?? null,
          }),
        ),
        concentration: perEpoch(
          period,
          onRecord(figures.concentration),
          (point) => ({
            top10Percent: point?.top10 ?? null,
            top25Percent: point?.top25 ?? null,
            top50Percent: point?.top50 ?? null,
            top100Percent: point?.top100 ?? null,
          }),
        ),
        turnout: turnoutOf(figures.turnout),
        registeredTurnout: turnoutOf(figures.registeredTurnout),
      },
      freshness,
    };
  }

  @PublicRoute(getVotingBodyAnalytics)
  async votingBodies(
    @Input() input: PeriodInput,
  ): Promise<RouteAnswer<typeof getVotingBodyAnalytics>> {
    const { period, freshness } = await this.start(input);
    const { closedActions, votesByType, turnout, committee } =
      await this.bodyFigures.getVotingBodies(period.from, period.to);
    // The site's series say that something is missing; these say what.
    const missing = [
      ...(turnout.latestEpoch !== null && turnout.latestEpoch < period.to
        ? ['proposals_behind']
        : []),
      ...(new Set(turnout.points.map(({ actionId }) => actionId)).size <
      (closedActions ?? 0)
        ? ['proposal_tally_gap']
        : []),
      ...turnout.points
        .flatMap(({ reasons }) => reasons)
        .filter((reason) => reason !== 'no_votes_cast'),
    ];
    return {
      data: {
        period,
        closedActions,
        byType: {
          ...coverageOf(votesByType, missing),
          points: votesByType.points.map((point) => ({
            type: publicActionType.get(point.type) ?? null,
            body: point.body,
            actions: point.closedActions,
            ...sharesOf(point),
          })),
        },
        actions: {
          ...coverageOf(turnout, missing),
          points: turnout.points.map((point) => ({
            actionId: point.actionId,
            type: publicActionType.get(point.type) ?? null,
            closedEpoch: point.closedEpoch,
            body: point.body,
            ...sharesOf(point),
            thresholdPercent: chainThreshold(point),
            reasons: point.reasons,
          })),
        },
        committee: perEpoch(
          period,
          // Its first epoch is the first that was read, not the start of a record.
          { ...committee, onRecordFromEpoch: null },
          (point) => ({
            seats: point?.seated ?? null,
            minimumSeats: point?.minimumSize ?? null,
            thresholdPercent: point ? chainThreshold(point) : null,
          }),
          committee.points.flatMap(({ reasons }) => reasons),
        ),
      },
      freshness,
    };
  }

  @PublicRoute(getGovernanceActionAnalytics)
  async governanceActions(
    @Input() input: PeriodInput,
  ): Promise<RouteAnswer<typeof getGovernanceActionAnalytics>> {
    const { period, freshness } = await this.start(input);
    const { actions, depositsLocked } =
      await this.actionFigures.getActions(period);
    const { data } = actions;
    const inVoting = new Map(
      data?.inVoting.map(({ epoch, count }) => [epoch, count]),
    );
    const medians = new Map(
      data?.timing.byType.map((row) => [row.type, row.epochsToEnactment]),
    );
    return {
      data: {
        period,
        actions: {
          ...partCoverage(actions),
          figures: data && {
            submitted: data.keyFigures.submittedInPeriod,
            enacted: data.keyFigures.enactedInPeriod,
            closed: data.keyFigures.votingClosedInPeriod,
            inVotingNow: data.keyFigures.inVotingNow,
            medianEpochsToEnactment: data.keyFigures.medianEpochsToEnactment,
            byType: data.outcomes.map((row) => ({
              type: row.type,
              submitted: row.submitted,
              enacted: row.enacted,
              expired: row.expired,
              dropped: row.dropped,
              live: row.live,
              medianEpochsToEnactment: medians.get(row.type) ?? null,
            })),
          },
        },
        perEpoch: {
          ...sinceRecord(period, actions.onRecordFrom, partCoverage(actions)),
          points: everyEpoch(period, data?.submitted ?? [], (point, epoch) => ({
            submitted: point
              ? point.types.reduce((sum, { count }) => sum + count, 0)
              : null,
            inVoting: inVoting.get(epoch) ?? null,
          })),
        },
        deposits: {
          ...sinceRecord(
            period,
            depositsLocked.onRecordFrom,
            partCoverage(depositsLocked),
          ),
          points: everyEpoch(period, depositsLocked.data ?? [], (point) => ({
            lovelace: point?.amount ?? null,
          })),
        },
      },
      freshness,
    };
  }

  private async start({ from, to }: PeriodInput) {
    const freshness = await gatewayFreshness(this.gateway, this.governance);
    const chainEpoch = await this.governance.getChainEpoch();
    const period = analyticsPeriod(from, to, chainEpoch);
    if (period.to - period.from >= MAX_ANALYTICS_EPOCHS)
      throw new BadRequestException(
        `A period can have ${MAX_ANALYTICS_EPOCHS} epochs at most`,
      );
    return { period, freshness };
  }
}

/** The site shows a default when the chain's threshold is not known; `/v1` gives null. */
const chainThreshold = (point: BodyActionPoint | CommitteePoint) =>
  point.thresholdIsDefault ? null : point.threshold;

const amountOf = (amount: DelegationAmount | undefined) => ({
  delegators: amount?.addresses ?? null,
  lovelace: amount?.lovelace ?? null,
});

const sharesOf = (point: {
  yes: number | null;
  no: number | null;
  abstain: number | null;
  turnout: number | null;
}) => ({
  yesPercent: point.yes,
  noPercent: point.no,
  abstainPercent: point.abstain,
  turnoutPercent: point.turnout,
});

/** A row for each epoch of the period, so a missing figure is a null and not a gap. */
function everyEpoch<P extends { epoch: number }, T>(
  { from, to }: EpochPeriod,
  points: P[],
  figures: (point: P | undefined, epoch: number) => T,
) {
  const known = new Map(points.map((point) => [point.epoch, point]));
  return Array.from({ length: to - from + 1 }, (_, i) => ({
    epoch: from + i,
    ...figures(known.get(from + i), from + i),
  }));
}

type Coverage = {
  state: AnalyticsSeries<unknown>['status'];
  reasons: string[];
  latestEpoch: number | null;
  updatedAt: string | null;
};

function coverageOf(
  series: Omit<AnalyticsSeries<unknown>, 'points'>,
  more: string[] = [],
): Coverage {
  const { status, reason, latestEpoch, updatedAt } = series;
  const reasons = [...new Set([...(reason ? [reason] : []), ...more])];
  if (status !== 'complete' && !reasons.length)
    reasons.push('source_unavailable');
  return {
    state: status,
    reasons: status === 'complete' ? [] : reasons,
    latestEpoch,
    updatedAt: isoDate(updatedAt),
  };
}

const partCoverage = ({
  status,
  reasons,
  source,
}: AnalyticsPart<unknown>): Coverage => ({
  state: status,
  reasons,
  latestEpoch: source.latestEpoch,
  updatedAt: source.readAt,
});

/** The site leaves out the epochs before a record starts; here they are nulls too. */
function sinceRecord(
  { from, to }: EpochPeriod,
  first: number | null,
  coverage: Coverage,
): Coverage {
  if (first === null || from >= first) return coverage;
  const reason = 'before_first_record';
  // Nothing else can be missing from a period that ends before the record.
  if (to < first)
    return { ...coverage, state: 'unavailable', reasons: [reason] };
  return {
    ...coverage,
    state: coverage.state === 'unavailable' ? 'unavailable' : 'partial',
    reasons: [reason, ...coverage.reasons],
  };
}

const perEpoch = <P extends { epoch: number }, T>(
  period: EpochPeriod,
  series: AnalyticsSeries<P>,
  figures: (point: P | undefined) => T,
  reasons?: string[],
) => ({
  ...sinceRecord(period, series.onRecordFromEpoch, coverageOf(series, reasons)),
  points: everyEpoch(period, series.points, figures),
});

const turnoutOf = (series: DRepTurnoutSeries) => ({
  ...coverageOf(series),
  points: series.points.map(({ actionId, closedEpoch, percentage }) => ({
    actionId,
    closedEpoch,
    percent: percentage,
  })),
  average: series.rollingAverage.map(({ epoch, percentage, actionCount }) => ({
    epoch,
    percent: percentage,
    actions: actionCount,
  })),
});
