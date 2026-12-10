import {
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { cachedChainEpoch } from '../governance/profile-metrics';
import { committeeReadNetwork } from '../governance/committee-epoch';
import { loadGatewayCommittees } from '../governance/committee-gateway';
import {
  GatewayActions,
  mapBounded,
  type ActionSnapshot,
  type GatewayAction,
} from '../governance/gateway-actions';
import { gatewayFailureReason } from '../governance/gateway-failure';
import {
  GatewayVotes,
  type GatewayTally,
  type GatewayVote,
} from '../governance/gateway-votes';
import type { SnapshotNetwork } from '../governance/snapshot-network';
import { inBatches } from '../common/in-batches';
import {
  epochParameters,
  type TallyEnvelope,
} from '../governance/governance-tally-source';
import { isoDate } from '../governance-actions/governance-action-freshness';
import { analyticsPeriod } from './analytics-period';
import type { AnalyticsSeries } from './drep-analytics.types';
import {
  bodyAverages,
  bodyPoint,
  committeePoint,
  type ClosedBodyAction,
} from './voting-bodies-analytics';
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
type CommitteeRead = Coverage & { snapshots: { epochNo: number }[] };
type Counted = { envelope: TallyEnvelope; raw: GatewayTally };
const VOTES_SOURCE = 'Cardano gateway / proposal tallies';
const TURNOUT_SOURCE = 'Cardano gateway / proposal tallies and committee';
const COMMITTEE_SOURCE =
  'Cardano gateway / committee / exact-epoch protocol parameters';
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
/** The first epoch in which voting on an action was over, as the synced `CLOSED_EPOCH_SQL` defined it. */
export function closedEpoch(a: GatewayAction): number | null {
  const closed = [
    a.ratified_epoch,
    a.dropped_epoch,
    a.expired_epoch,
    a.enacted_epoch,
  ].filter((e): e is number => e !== null);
  return closed.length ? Math.min(...closed) : null;
}

/**
 * Voting body analytics from the Cardano gateway only: closed actions from the
 * shared proposals snapshot, per-body counts and lovelace from each action's
 * tally (cached permanently once closed), seats from the committee route.
 */
@Injectable()
export class VotingBodiesAnalyticsService {
  private readonly logger = new Logger(VotingBodiesAnalyticsService.name);
  constructor(
    @Inject(BlockfrostService) private readonly chain: BlockfrostService,
    @Inject(GatewayActions) private readonly actions: GatewayActions,
    @Inject(GatewayVotes) private readonly votes: GatewayVotes,
  ) {}

  async getVotingBodies(
    from?: number,
    to?: number,
  ): Promise<VotingBodiesAnalytics> {
    const [tip, ledger] = await Promise.all([
      cachedChainEpoch(this.chain),
      this.read<ActionSnapshot>('proposals', () => this.actions.snapshot()),
    ]);
    const chainEpoch = tip ?? ledger?.epoch ?? null;
    if (chainEpoch === null)
      throw new ServiceUnavailableException(
        'The current chain epoch and gateway proposals are unavailable.',
      );
    const period = analyticsPeriod(from, to, chainEpoch);
    const epochs = Array.from(
      { length: period.to - period.from + 1 },
      (_, i) => period.from + i,
    );
    const committeeNetwork = committeeReadNetwork();
    const closed = (ledger?.actions ?? []).flatMap((a) => {
      const epoch = closedEpoch(a);
      return epoch === null || epoch > chainEpoch ? [] : [{ a, epoch }];
    });
    const actions: ClosedBodyAction[] = closed
      .filter(({ epoch }) => epoch >= period.from && epoch <= period.to)
      .sort((x, y) => x.epoch - y.epoch || x.a.id.localeCompare(y.a.id))
      .map(({ a, epoch }) => ({
        id: a.id,
        governance_type: a.governance_type,
        expiration_epoch: a.expiration,
        ratified_epoch: a.ratified_epoch,
        enacted_epoch: a.enacted_epoch,
        dropped_epoch: a.dropped_epoch,
        expired_epoch: a.expired_epoch,
        closed_epoch: epoch,
      }));
    const coverage: Coverage | null = ledger && {
      first_epoch: closed.length
        ? Math.min(...closed.map(({ epoch }) => epoch))
        : null,
      latest_epoch: ledger.epoch,
      updated_at: ledger.updatedAt,
    };
    const counted = ledger
      ? await this.counted(
          ledger,
          actions.map((a) => a.id),
        )
      : new Map<string, Counted>();
    const committeeVotes = ledger
      ? await this.committeeVoteEpochs(ledger, actions)
      : null;
    // Seats and terms need no votes; vote epochs only widen hot-key resolution.
    const committee = committeeNetwork
      ? await this.read('committee epochs', () =>
          this.gatewayCommittee(committeeNetwork, epochs, committeeVotes ?? []),
        )
      : null;
    const snapshots = new Map<number, unknown>();
    const duplicate = new Set<number>();
    for (const s of committee?.snapshots ?? []) {
      if (snapshots.has(s.epochNo)) duplicate.add(s.epochNo);
      snapshots.set(s.epochNo, s);
    }
    for (const epoch of duplicate) snapshots.delete(epoch);
    const params = new Map<number, Record<string, unknown> | null>();
    await inBatches(
      committee?.snapshots.map((s) => s.epochNo) ?? [],
      6,
      async (epoch) => {
        params.set(epoch, await epochParameters(this.chain, epoch));
      },
    );
    const points: BodyActionPoint[] = [];
    for (const action of actions) {
      const tally = counted.get(action.id);
      if (!tally) continue;
      for (const body of tally.envelope.tallies) {
        const raw =
          body.body === 'drep'
            ? tally.raw.drep.lovelace
            : body.body === 'spo'
              ? tally.raw.spo.lovelace
              : null;
        points.push(
          bodyPoint(
            action,
            body,
            tally.envelope.committeeDidNotVote ?? null,
            raw?.not_voted ?? null,
          ),
        );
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
      typeof coverage?.latest_epoch !== 'number' ||
      coverage.latest_epoch < period.to;
    const gaps = counted.size < actions.length;
    const missing = points.some((p) =>
      p.reasons.some((r) => r !== 'no_votes_cast'),
    );
    const pools = [...counted.values()]
      .filter((c) => c.raw.spo.lovelace !== null)
      .map((c) => c.raw.power_epoch);
    const tallied =
      ledger !== null && (actions.length === 0 || counted.size > 0);
    if (!tallied && !committee)
      throw new ServiceUnavailableException(
        'Voting bodies analytics are unavailable.',
      );
    return {
      period,
      chainEpoch,
      closedActions: ledger ? actions.length : null,
      votesByType: tallied
        ? series(
            VOTES_SOURCE,
            coverage,
            bodyAverages(actions, points),
            stale || gaps || missing,
          )
        : blank(VOTES_SOURCE),
      turnout: tallied
        ? series(TURNOUT_SOURCE, coverage, points, stale || gaps || missing)
        : blank(TURNOUT_SOURCE),
      committee: series(
        COMMITTEE_SOURCE,
        committee,
        committeePoints,
        committeePoints.some((p) => p.reasons.length > 0) ||
          typeof committee?.latest_epoch !== 'number' ||
          committee.latest_epoch < period.to,
      ),
      coverage: {
        // Earliest pool snapshot this response observed, not a gateway-wide claim.
        poolSnapshotsFromEpoch: pools.length ? Math.min(...pools) : null,
      },
    };
  }

  /** Canonical tallies with the raw lovelace they were weighed from; a failed action is left out, never zeroed. */
  private async counted(
    ledger: ActionSnapshot,
    ids: string[],
  ): Promise<Map<string, Counted>> {
    const envelopes =
      (await this.read('proposal tallies', () =>
        this.votes.tallies(ids, { includeCommitteeNonVoters: true }),
      )) ?? new Map<string, TallyEnvelope>();
    const byId = new Map(ledger.actions.map((a) => [a.id, a]));
    const rows = await mapBounded([...envelopes], async ([id, envelope]) => {
      const action = byId.get(id);
      if (!action) return null;
      // Served from the memo/cache tallies() just filled: no second request.
      const raw = await this.votes.tally(action).catch(() => null);
      return raw ? ([id, { envelope, raw }] as const) : null;
    });
    return new Map(rows.filter((r) => r !== null));
  }

  /**
   * The tally has committee counts but not vote epochs, and the voters list
   * has no `counted` flag. Keep the cached committee walk: every counted vote
   * can require its own epoch to resolve the hot credential.
   */
  private async committeeVoteEpochs(
    ledger: ActionSnapshot,
    actions: ClosedBodyAction[],
  ): Promise<{ vote_epoch: number }[] | null> {
    const byId = new Map(ledger.actions.map((a) => [a.id, a]));
    try {
      const lists = await mapBounded(actions, (a) => {
        const action = byId.get(a.id);
        return action
          ? this.votes.committeeVotes(action)
          : Promise.resolve<GatewayVote[]>([]);
      });
      return lists
        .flat()
        .filter((v) => v.counted)
        .map((v) => ({ vote_epoch: v.epoch }));
    } catch (error) {
      this.warn('committee votes', error);
      return null;
    }
  }

  /** Same coverage shape as the former committee SQL, over the epochs the gateway answered. */
  private async gatewayCommittee(
    network: SnapshotNetwork,
    epochs: number[],
    votes: { vote_epoch: number }[],
  ): Promise<CommitteeRead> {
    const loaded = await loadGatewayCommittees(
      this.chain,
      network,
      epochs,
      votes,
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
      this.warn(source, error);
      return null;
    }
  }

  private warn(source: string, error: unknown) {
    this.logger.warn(
      `Voting bodies analytics source unavailable: ${source} (${gatewayFailureReason(error)})`,
    );
  }
}
