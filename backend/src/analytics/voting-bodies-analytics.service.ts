import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { TallyContext, TallyVote } from '../common/governance-tally.types';
import { currentChainEpoch } from '../governance/profile-metrics';
import {
  committeeContext,
  committeeReadNetwork,
  unavailableCommittee,
} from '../governance/committee-epoch';
import { calculateTally } from '../governance/governance-tally';
import {
  committeeGatewayEnabled,
  loadGatewayCommittees,
} from '../governance/committee-gateway';
import type { SnapshotNetwork } from '../governance/snapshot-network';
import { inBatches } from '../common/in-batches';
import {
  epochParameters,
  TALLY_VOTES_SQL,
  tallyVotesByAction,
} from '../governance/governance-tally-source';
import {
  loadStakeEpochs,
  stakeTalliesEnabled,
} from '../governance/stake-epoch-source';
import { isoDate } from '../governance-actions/governance-action-freshness';
import { analyticsPeriod } from './analytics-period';
import { DRepAnalyticsService } from './drep-analytics.service';
import type { AnalyticsSeries } from './drep-analytics.types';
import {
  bodyAverages,
  bodyPoint,
  committeePoint,
  type ClosedBodyAction,
} from './voting-bodies-analytics';
import {
  BODY_ACTIONS_SQL,
  BODY_COMMITTEE_SQL,
  BODY_POOL_COVERAGE_SQL,
} from './voting-bodies-analytics.sql';
import type {
  BodyActionPoint,
  CommitteePoint,
  VotingBodiesAnalytics,
} from './voting-bodies-analytics.types';

type Coverage = {
  first_epoch: number | null;
  latest_epoch: number | null;
  updated_at: Date | string | null;
};
type ActionRead = Coverage & { actions: ClosedBodyAction[] };
type CommitteeRead = Coverage & { snapshots: { epochNo: number }[] };
type VoteRow = TallyVote & { proposal_id: string };
const blank = <T>(source: string): AnalyticsSeries<T> => ({
  source,
  status: 'unavailable',
  onRecordFromEpoch: null,
  latestEpoch: null,
  updatedAt: null,
  points: [],
});
function series<T>(
  source: string,
  coverage: Coverage | null,
  points: T[],
  partial: boolean,
): AnalyticsSeries<T> {
  return coverage
    ? {
        source,
        status: partial ? 'partial' : 'complete',
        onRecordFromEpoch: coverage.first_epoch,
        latestEpoch: coverage.latest_epoch,
        updatedAt: isoDate(coverage.updated_at),
        points,
      }
    : blank(source);
}

@Injectable()
export class VotingBodiesAnalyticsService {
  private readonly logger = new Logger(VotingBodiesAnalyticsService.name);
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly chain: BlockfrostService,
    private readonly config: ConfigService,
    private readonly dreps: DRepAnalyticsService,
  ) {}

  async getVotingBodies(
    from?: number,
    to?: number,
  ): Promise<VotingBodiesAnalytics> {
    const chainEpoch = await currentChainEpoch(this.chain);
    if (chainEpoch === null)
      throw new ServiceUnavailableException(
        'The current chain epoch is unavailable.',
      );
    const period = analyticsPeriod(from, to, chainEpoch);
    const epochs = Array.from(
      { length: period.to - period.from + 1 },
      (_, i) => period.from + i,
    );
    const network = this.config.get<string>('CARDANO_NETWORK');
    const readNetwork = committeeReadNetwork();
    const committeeNetwork = readNetwork === network ? network : null;
    // COMMITTEE_GATEWAY: committee epochs come from the gateway once the votes are known.
    const gatewayNetwork =
      readNetwork !== undefined &&
      committeeNetwork !== null &&
      committeeGatewayEnabled(this.chain)
        ? readNetwork
        : null;
    const [actions, storedCommittee, dreps, poolCoverage] = await Promise.all([
      this.read(
        'closed actions',
        async () =>
          (
            await this.db.query<ActionRead[]>(BODY_ACTIONS_SQL, [
              period.to,
              period.from,
              chainEpoch,
            ])
          )[0],
      ),
      committeeNetwork && !gatewayNetwork
        ? this.read(
            'committee epochs',
            async () =>
              (
                await this.db.query<CommitteeRead[]>(BODY_COMMITTEE_SQL, [
                  chainEpoch,
                  epochs,
                  committeeNetwork,
                ])
              )[0],
          )
        : null,
      this.read('DRep turnout', () =>
        this.dreps.getDReps(period.from, period.to),
      ),
      stakeTalliesEnabled()
        ? this.read(
            'pool coverage',
            async () =>
              (
                await this.db.query<{ first_epoch: number | null }[]>(
                  BODY_POOL_COVERAGE_SQL,
                  [chainEpoch],
                )
              )[0],
          )
        : null,
    ]);
    const ids = actions?.actions.map((a) => a.id) ?? [];
    const [votes, distributions] = await Promise.all([
      actions
        ? this.read<VoteRow[]>('proposal votes', () => {
            if (ids.length === 0) return Promise.resolve<VoteRow[]>([]);
            return this.db.query<VoteRow[]>(TALLY_VOTES_SQL, [ids]);
          })
        : null,
      this.read('stake distributions', () =>
        loadStakeEpochs(this.db, [
          ...new Set([
            ...(actions?.actions.map((a) => a.closed_epoch) ?? []),
            ...(typeof poolCoverage?.first_epoch !== 'number'
              ? []
              : [poolCoverage.first_epoch]),
          ]),
        ]),
      ),
    ]);
    const committee = gatewayNetwork
      ? await this.read('committee epochs', () =>
          this.gatewayCommittee(gatewayNetwork, epochs, votes ?? []),
        )
      : storedCommittee;
    const snapshots = new Map<number, unknown>();
    const duplicate = new Set<number>();
    for (const s of committee?.snapshots ?? []) {
      if (snapshots.has(s.epochNo)) duplicate.add(s.epochNo);
      snapshots.set(s.epochNo, s);
    }
    for (const epoch of duplicate) snapshots.delete(epoch);
    const params = new Map<number, Record<string, unknown> | null>();
    const needed = [
      ...new Set([
        ...(actions?.actions.map((a) => a.closed_epoch) ?? []),
        ...(committee?.snapshots.map((s) => s.epochNo) ?? []),
      ]),
    ];
    await inBatches(needed, 6, async (epoch) => {
      params.set(epoch, await epochParameters(this.chain, epoch));
    });
    const { votesByAction: byAction, invalidPoolVoters: invalidPools } =
      tallyVotesByAction(votes ?? []);
    const drepPoints = new Map(
      dreps?.turnout.points.map((p) => [p.actionId, p]) ?? [],
    );
    const points: BodyActionPoint[] = [];
    if (actions && votes)
      for (const action of actions.actions) {
        const epoch = action.closed_epoch;
        const context: TallyContext = {
          epoch,
          parameters: params.get(epoch) ?? null,
          ...(committeeNetwork
            ? committeeContext(snapshots.get(epoch), committeeNetwork, epoch)
            : unavailableCommittee()),
          drepDistribution: distributions?.get(epoch)?.drepDistribution ?? null,
          poolDistribution: invalidPools.has(action.id)
            ? null
            : (distributions?.get(epoch)?.poolDistribution ?? null),
        };
        const tally = calculateTally(
          action,
          byAction.get(action.id) ?? [],
          context,
          true,
        );
        for (const body of tally.tallies) {
          const point = bodyPoint(
            action,
            body,
            tally.committeeDidNotVote ?? null,
            context.poolDistribution,
            drepPoints.get(action.id),
          );
          if (body.body === 'drep' && dreps?.turnout.status === 'partial')
            point.reasons.push('drep_turnout_source_partial');
          points.push(point);
        }
      }
    const committeePoints: CommitteePoint[] =
      committeeNetwork && committee
        ? epochs.map((epoch) =>
            committeePoint(
              epoch,
              snapshots.get(epoch),
              committeeNetwork,
              params.get(epoch) ?? null,
            ),
          )
        : [];
    const stale =
      typeof actions?.latest_epoch !== 'number' ||
      actions.latest_epoch < period.to ||
      (actions.first_epoch !== null && period.from < actions.first_epoch);
    const missing = points.some((p) =>
      p.reasons.some((r) => r !== 'no_votes_cast'),
    );
    return {
      period,
      chainEpoch,
      closedActions: actions?.actions.length ?? null,
      votesByType:
        actions && votes
          ? series(
              'Proposal votes / canonical tally / closing-epoch stake',
              actions,
              bodyAverages(actions.actions, points),
              stale || missing,
            )
          : blank('Proposal votes / canonical tally / closing-epoch stake'),
      turnout:
        actions && votes
          ? series(
              'Proposal votes / closing-epoch stake and committee seats',
              actions,
              points,
              stale || missing,
            )
          : blank('Proposal votes / closing-epoch stake and committee seats'),
      committee: series(
        'Committee epoch snapshots / exact-epoch protocol parameters',
        committee,
        committeePoints,
        committeePoints.some((p) => p.reasons.length > 0) ||
          typeof committee?.latest_epoch !== 'number' ||
          committee.latest_epoch < period.to,
      ),
      coverage: {
        poolSnapshotsFromEpoch:
          typeof poolCoverage?.first_epoch === 'number' &&
          Array.isArray(
            distributions?.get(poolCoverage.first_epoch)?.poolDistribution,
          )
            ? poolCoverage.first_epoch
            : null,
      },
    };
  }

  /** Same coverage shape as BODY_COMMITTEE_SQL, over the epochs the gateway answered. */
  private async gatewayCommittee(
    network: SnapshotNetwork,
    epochs: number[],
    votes: VoteRow[],
  ): Promise<CommitteeRead> {
    const loaded = await loadGatewayCommittees(
      this.chain,
      network,
      epochs,
      votes.filter((v) => v.voter_role === 'constitutional_committee'),
    );
    const answered = [...loaded.keys()].sort((a, b) => a - b);
    return {
      first_epoch: answered[0] ?? null,
      latest_epoch: answered.at(-1) ?? null,
      updated_at: answered.length ? new Date() : null,
      snapshots: answered.flatMap((e) => loaded.get(e) ?? []),
    };
  }

  private async read<T>(
    source: string,
    load: () => Promise<T>,
  ): Promise<T | null> {
    try {
      return await load();
    } catch (error) {
      this.logger.warn(
        `Voting bodies analytics source unavailable: ${source} (${error instanceof Error ? error.message : String(error)})`,
      );
      return null;
    }
  }
}
