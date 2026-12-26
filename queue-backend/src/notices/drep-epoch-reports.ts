import { Processor } from '@nestjs/bullmq';
import { Inject } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { GovernanceIdentity } from '../governance-core/auth/governance-session.contract';
import { readActionSummaries } from '../governance-core/governance-actions/action-summaries';
import {
  actionRef,
  GatewayActions,
  mapBounded,
  type GatewayAction,
} from '../governance-core/governance/gateway-actions';
import { GatewayDRepDelegations } from '../governance-core/governance/gateway-drep-delegations';
import { NOTIFICATION_LOCK } from '../notifications/shared/notification-lock';
import { NOTIFICATION_CHANNELS } from '../governance-core/notifications/notification-preferences';
import type {
  Action,
  EpochReport,
} from '../governance-core/notifications/voting-center-notice.contract';
import { VotingCenterNotices } from '../governance-core/notifications/voting-center-notices';
import { WORKER_METRICS } from '../queue.constants';
import { Queues } from '../queue.types';
import { RuntimeConfigService } from '../runtime-config/shared/runtime-config.service';
import {
  delegatorChanges,
  openDuring,
  openForDrep,
  readPower,
  readRanks,
  readRegistration,
  readVoteEpochs,
  votingActivity,
} from './drep-epoch-facts';
import { gatewayDrepId } from './drep-id';
import { failureReason, Held, SwitchedNoticeJob } from './notice-job';

type Drep = GovernanceIdentity & { role: 'drep' };
/** Each report takes four gateway reads, so fewer DReps are read at once than elsewhere. */
const CONCURRENT_REPORTS = 3;
/** A DRep due a report. `id` is the CIP-129 form the gateway answers with. */
type Due = { drep: Drep; id: string; rank: number | null };
/** What every report of a run shares. */
type Shared = {
  closed: number;
  current: number;
  /** Actions open for voting during the closed epoch. */
  eligible: GatewayAction[];
  /** Actions open now. */
  open: Action[];
  /** The oldest epoch any of them can hold a vote from. */
  since: number;
  ranks: Map<string, number>;
};

/**
 * Sends each signed-in DRep one report per closed epoch: delegators, voting power, votes
 * and the actions still waiting. An epoch is reported once its figures are final: the
 * verified delegation history has passed its end and the voting power after it is on
 * record. A cursor per DRep holds the last epoch told; it moves in the same transaction
 * as the notice, so neither a restart nor a second worker repeats a report. After a gap
 * only the newest settled epoch is told.
 */
@Processor(Queues.DREP_EPOCH_REPORTS, { metrics: WORKER_METRICS })
export class DRepEpochReports extends SwitchedNoticeJob {
  private readonly delegations: GatewayDRepDelegations;

  constructor(
    private readonly db: DataSource,
    private readonly chain: BlockfrostService,
    private readonly gateway: GatewayActions,
    private readonly notices: VotingCenterNotices,
    @Inject(RuntimeConfigService)
    runtimeConfig: Pick<RuntimeConfigService, 'isEnabled'>,
  ) {
    super(runtimeConfig);
    this.delegations = new GatewayDRepDelegations(chain);
  }

  async run(now: Date) {
    const { epoch: current } = await this.gateway.point();
    // A first report covers the epoch open now, so nobody is told about older ones.
    await this.start(current - 1);
    const done = { reports: 0, waiting: 0 };
    const pending = await this.behind(current - 1);
    if (!pending.length) return done;
    const settled = (await this.delegations.throughEpoch(current)) - 1;
    const closed = Math.min(current - 1, settled);
    const due = await this.behind(closed);
    done.waiting = pending.length - due.length;
    if (!due.length) return done;

    const shared = await this.shared(due, closed, current);
    const held = new Held();
    const report = async (drep: Due) => {
      try {
        const outcome = await this.tell(drep, shared, now);
        if (outcome === 'reported') done.reports++;
        if (outcome === 'waiting') done.waiting++;
      } catch (error) {
        // The cursor stays where it was; the next run writes this report again.
        held.add(error);
      }
    };
    await mapBounded(due, report, CONCURRENT_REPORTS);
    return held.settle(done);
  }

  private async tell(
    { drep, id, rank }: Due,
    { closed, current, eligible, open, since, ranks }: Shared,
    now: Date,
  ): Promise<'reported' | 'waiting' | 'skipped'> {
    const { registered, powerEpoch } = await readRegistration(this.chain, id);
    if (powerEpoch <= closed) return 'waiting';
    if (!registered) {
      await this.write(drep, closed, null, null, now);
      return 'skipped';
    }
    const [power, moves, votes] = await Promise.all([
      readPower(this.chain, id, closed),
      this.delegations.fresh(id, closed, closed),
      readVoteEpochs(this.chain, id, since),
    ]);
    if (moves.throughEpoch <= closed) return 'waiting';
    const place = ranks.get(id) ?? null;
    const report: EpochReport = {
      epoch: closed,
      currentEpoch: current,
      power,
      delegators: delegatorChanges(moves, closed),
      rank: place === null ? null : { now: place, before: rank },
      activity: votingActivity(votes, eligible, closed),
      open: openForDrep(open, votes),
    };
    return (await this.write(drep, closed, place, report, now))
      ? 'reported'
      : 'skipped';
  }

  /** Moves the cursor and writes the notice together; false when another run got there first. */
  private write(
    drep: Drep,
    closed: number,
    rank: number | null,
    report: EpochReport | null,
    at: Date,
  ): Promise<boolean> {
    return this.db.transaction(async (db) => {
      await db.query(NOTIFICATION_LOCK);
      const [claimed]: [unknown[], number] = await db.query(
        `UPDATE notification_drep_epoch_cursor
        SET through_epoch = $2, rank = $3, updated_at = now()
        WHERE drep_id = $1 AND through_epoch < $2 RETURNING drep_id`,
        [drep.credential, closed, rank],
      );
      if (!claimed.length) return false;
      if (report)
        await this.notices.accept(
          { kind: 'EpochReported', drep, report, at, epoch: closed },
          db,
        );
      return true;
    });
  }

  private async shared(
    due: Due[],
    closed: number,
    current: number,
  ): Promise<Shared> {
    const [{ actions }, listed, ranks] = await Promise.all([
      this.gateway.listActions(),
      this.gateway.openActions(),
      readRanks(this.chain, new Set(due.map(({ id }) => id))).catch(
        (error: unknown) => {
          // The rank is an extra: a report without it is still complete.
          this.logger.warn(`Ranks unavailable: ${failureReason(error)}`);
          return new Map<string, number>();
        },
      ),
    ]);
    const eligible = actions.filter((action) => openDuring(action, closed));
    const open = listed.filter((action) => openDuring(action, current));
    const summaries = await readActionSummaries(
      this.gateway,
      open.map(actionRef),
      current,
    );
    return {
      closed,
      current,
      eligible,
      ranks,
      since: Math.min(
        closed,
        ...[...eligible, ...open].map((action) => action.submitted_epoch),
      ),
      open: open.map((action) => {
        const ref = actionRef(action);
        const summary = summaries.get(ref);
        return {
          id: ref,
          title: summary?.title?.trim() ?? '',
          type: summary?.type ?? '',
          expiry: action.expiration,
        };
      }),
    };
  }

  /** Starts a cursor at `epoch` for every DRep that has none. */
  private async start(epoch: number) {
    await this.db.query(
      `INSERT INTO notification_drep_epoch_cursor (drep_id, through_epoch)
      SELECT credential, $1 FROM notification_recipient WHERE role = 'drep'
      ON CONFLICT DO NOTHING`,
      [epoch],
    );
  }

  /** DReps not told about `epoch` yet that left the report on for at least one channel. */
  private async behind(epoch: number): Promise<Due[]> {
    const rows: { credential: string; rank: number | null }[] =
      await this.db.query(
        `SELECT r.credential, c.rank FROM notification_recipient r
        JOIN notification_drep_epoch_cursor c ON c.drep_id = r.credential
        WHERE r.role = 'drep' AND c.through_epoch < $1 AND (
          SELECT count(*) FROM notification_preference p
          WHERE p.recipient = r.recipient AND p.event = 'epoch-report' AND NOT p.enabled
        ) < $2
        ORDER BY r.recipient`,
        [epoch, NOTIFICATION_CHANNELS.length],
      );
    return rows.flatMap(({ credential, rank }) => {
      const id = gatewayDrepId(credential);
      return id
        ? [{ drep: { role: 'drep' as const, credential }, id, rank }]
        : [];
    });
  }
}
