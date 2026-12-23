import { budgetUpstreamSyncEnabled } from '../budget-upstream/sync-enabled';
import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { Queues, RETIRED_QUEUES } from '../queue.types';
import schedules from './recurring-jobs.json';

export const RETIRED_QUEUE_OPENER = Symbol('RETIRED_QUEUE_OPENER');

/** The slice of a BullMQ queue the scheduler uses. */
export type ScheduledQueue = Pick<Queue, 'upsertJobScheduler'>;
type BudgetScheduledQueue = ScheduledQueue & Pick<Queue, 'removeJobScheduler'>;
export type RetiredQueue = Pick<Queue, 'removeJobScheduler' | 'close'>;
export type RetiredQueueOpener = (name: string) => RetiredQueue;

const reason = (error: unknown) =>
  error instanceof Error ? error.message : 'unknown scheduler error';

@Injectable()
export class JobSchedulerService implements OnModuleInit {
  private readonly logger = new Logger(JobSchedulerService.name);

  constructor(
    @InjectQueue(Queues.BUDGET_SNAPSHOTS)
    private readonly budgetSnapshotsQueue: ScheduledQueue,
    @InjectQueue(Queues.WALLET_LINK_PROOF)
    private readonly walletLinkProofQueue: ScheduledQueue,
    @InjectQueue(Queues.BUDGET_UPSTREAM_SYNC)
    private readonly budgetUpstreamSyncQueue: BudgetScheduledQueue,
    @InjectQueue(Queues.SITEMAP)
    private readonly sitemapQueue: ScheduledQueue,
    @InjectQueue(Queues.PROJECT_ACTIVITY)
    private readonly projectActivityQueue: ScheduledQueue,
    @Inject(RETIRED_QUEUE_OPENER)
    private readonly openRetired: RetiredQueueOpener,
  ) {}

  /** The app's own schedules come first, so a retired queue can never block them. */
  async onModuleInit() {
    try {
      await this.scheduleRecurringJobs();
    } catch (error) {
      this.logger.error(`Failed to schedule recurring jobs: ${reason(error)}`);
    }
    await this.retireChainSyncSchedulers();
  }

  async scheduleRecurringJobs() {
    const queues: Record<string, ScheduledQueue> = {
      [Queues.BUDGET_SNAPSHOTS]: this.budgetSnapshotsQueue,
      [Queues.WALLET_LINK_PROOF]: this.walletLinkProofQueue,
      [Queues.BUDGET_UPSTREAM_SYNC]: this.budgetUpstreamSyncQueue,
      [Queues.SITEMAP]: this.sitemapQueue,
      [Queues.PROJECT_ACTIVITY]: this.projectActivityQueue,
    };
    for (const job of schedules) {
      const queue = queues[job.queue];
      if (!queue) throw new Error(`Unknown recurring queue: ${job.queue}`);
      if (
        job.queue === String(Queues.BUDGET_UPSTREAM_SYNC) &&
        !budgetUpstreamSyncEnabled()
      ) {
        await this.budgetUpstreamSyncQueue.removeJobScheduler(job.id);
        continue;
      }
      await queue.upsertJobScheduler(
        job.id,
        { pattern: job.pattern },
        { name: job.name, data: job.data, opts: job.opts },
      );
      this.logger.log(`Scheduled recurring job ${job.id} (${job.pattern})`);
    }
  }

  /**
   * Chain data now comes from the gateway; stop Redis replaying the old sync
   * schedules. Each queue is tried on its own, so one failure is logged and the
   * rest are still removed on this boot.
   */
  async retireChainSyncSchedulers() {
    for (const name of RETIRED_QUEUES) {
      const id = `${name}-recurring`;
      try {
        const queue = this.openRetired(name);
        try {
          if (await queue.removeJobScheduler(id))
            this.logger.log(`Removed retired scheduler ${id}`);
        } finally {
          await queue.close();
        }
      } catch (error) {
        this.logger.error(
          `Failed to remove retired scheduler ${id}: ${reason(error)}`,
        );
      }
    }
  }
}
