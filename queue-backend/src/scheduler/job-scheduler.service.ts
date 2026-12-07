import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Queues } from '../queue.types';
import schedules from './recurring-jobs.json';

/** Schedulers whose consumers were removed; boot deletes them from Redis. */
export const RETIRED_SCHEDULERS = [
  { queue: Queues.TREASURY_HISTORY, id: 'treasury-history-recurring' },
  {
    queue: Queues.DELEGATION_STAKE_HISTORY,
    id: 'delegation-stake-history-recurring',
  },
] as const;

@Injectable()
export class JobSchedulerService implements OnModuleInit {
  private readonly logger = new Logger(JobSchedulerService.name);

  constructor(
    @InjectQueue(Queues.BUDGET_SNAPSHOTS)
    private budgetSnapshotsQueue: Queue,
    @InjectQueue(Queues.STAKE_SYNC)
    private stakeSyncQueue: Queue,
    @InjectQueue(Queues.GOVERNANCE_SYNC)
    private governanceSyncQueue: Queue,
    @InjectQueue(Queues.PROPOSALS_SYNC)
    private proposalsSyncQueue: Queue,
    @InjectQueue(Queues.DREP_VOTES_SYNC)
    private drepVotesSyncQueue: Queue,
    @InjectQueue(Queues.TIMELINE_WATCHER)
    private timelineWatcherQueue: Queue,
    @InjectQueue(Queues.TREASURY_HISTORY)
    private treasuryHistoryQueue: Queue,
    @InjectQueue(Queues.DELEGATION_STAKE_HISTORY)
    private delegationStakeHistoryQueue: Queue,
    @InjectQueue(Queues.WALLET_LINK_PROOF)
    private walletLinkProofQueue: Queue,
    @InjectQueue(Queues.CIP179_INDEX)
    private cip179IndexQueue: Queue,
  ) {}

  async onModuleInit() {
    await this.scheduleRecurringJobs();
  }

  async scheduleRecurringJobs() {
    try {
      const queues: Record<string, Queue> = {
        [Queues.BUDGET_SNAPSHOTS]: this.budgetSnapshotsQueue,
        [Queues.STAKE_SYNC]: this.stakeSyncQueue,
        [Queues.GOVERNANCE_SYNC]: this.governanceSyncQueue,
        [Queues.PROPOSALS_SYNC]: this.proposalsSyncQueue,
        [Queues.DREP_VOTES_SYNC]: this.drepVotesSyncQueue,
        [Queues.TIMELINE_WATCHER]: this.timelineWatcherQueue,
        [Queues.WALLET_LINK_PROOF]: this.walletLinkProofQueue,
        [Queues.CIP179_INDEX]: this.cip179IndexQueue,
      };
      for (const job of schedules) {
        const queue = queues[job.queue];
        if (!queue) throw new Error(`Unknown recurring queue: ${job.queue}`);
        await queue.upsertJobScheduler(
          job.id,
          { pattern: job.pattern },
          {
            name: job.name,
            data: job.data,
            opts: job.opts,
          },
        );
        this.logger.log(`Scheduled recurring job ${job.id} (${job.pattern})`);
      }
      const retired: Record<string, Queue> = {
        [Queues.TREASURY_HISTORY]: this.treasuryHistoryQueue,
        [Queues.DELEGATION_STAKE_HISTORY]: this.delegationStakeHistoryQueue,
      };
      for (const { queue, id } of RETIRED_SCHEDULERS)
        if (await retired[queue].removeJobScheduler(id))
          this.logger.log(`Removed retired recurring job ${id}`);
    } catch (error) {
      this.logger.error(
        `Failed to schedule recurring jobs: ${error instanceof Error ? error.message : 'unknown scheduler error'}`,
      );
    }
  }
}
