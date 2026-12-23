import { budgetUpstreamSyncEnabled } from '../budget-upstream/sync-enabled';
import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import type { JobsOptions, Queue } from 'bullmq';
import { INTERVAL_COMPLETED_JOBS } from '../queue.constants';
import { Queues, RETIRED_QUEUES } from '../queue.types';
import schedules from './recurring-jobs.json';

export const RETIRED_QUEUE_OPENER = Symbol('RETIRED_QUEUE_OPENER');

/** The slice of a BullMQ queue the scheduler uses. */
export type ScheduledQueue = Pick<
  Queue,
  | 'getJobSchedulers'
  | 'remove'
  | 'removeJobScheduler'
  | 'setGlobalConcurrency'
  | 'upsertJobScheduler'
>;
export type RetiredQueue = Pick<Queue, 'removeJobScheduler' | 'close'>;
export type RetiredQueueOpener = (name: string) => RetiredQueue;

/** An entry of recurring-jobs.json: a cron `pattern`, or `every` in milliseconds. */
export type RecurringJob = {
  queue: string;
  id: string;
  name: string;
  data: object;
  opts: Omit<JobsOptions, 'jobId' | 'repeat' | 'delay'>;
} & (
  | { pattern: string; every?: undefined }
  | { every: number; pattern?: undefined }
);

const recurringJobs: readonly RecurringJob[] = schedules;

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
    private readonly budgetUpstreamSyncQueue: ScheduledQueue,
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

  async scheduleRecurringJobs(jobs = recurringJobs) {
    const queues: Record<string, ScheduledQueue> = {
      [Queues.BUDGET_SNAPSHOTS]: this.budgetSnapshotsQueue,
      [Queues.WALLET_LINK_PROOF]: this.walletLinkProofQueue,
      [Queues.BUDGET_UPSTREAM_SYNC]: this.budgetUpstreamSyncQueue,
      [Queues.SITEMAP]: this.sitemapQueue,
      [Queues.PROJECT_ACTIVITY]: this.projectActivityQueue,
    };
    const wanted = jobs.filter(
      (job) =>
        job.queue !== String(Queues.BUDGET_UPSTREAM_SYNC) ||
        budgetUpstreamSyncEnabled(),
    );
    // First, so a schedule that fails to register never keeps a dropped one running.
    await this.removeDroppedSchedules(queues, wanted);
    for (const job of wanted) {
      const queue = queues[job.queue];
      if (!queue) throw new Error(`Unknown recurring queue: ${job.queue}`);
      // BullMQ queues the next run as soon as one starts, so without this limit
      // another pod would run it alongside a slow one.
      await queue.setGlobalConcurrency(1);
      const interval = job.every !== undefined;
      await queue.upsertJobScheduler(
        job.id,
        interval ? { every: job.every } : { pattern: job.pattern },
        {
          name: job.name,
          data: job.data,
          opts: interval
            ? { removeOnComplete: INTERVAL_COMPLETED_JOBS, ...job.opts }
            : job.opts,
        },
      );
      this.logger.log(
        `Scheduled recurring job ${job.id} (${interval ? `every ${job.every} ms` : job.pattern})`,
      );
    }
  }

  /** Redis keeps a schedule until told otherwise, so one no longer wanted is removed. */
  private async removeDroppedSchedules(
    queues: Record<string, ScheduledQueue>,
    wanted: readonly RecurringJob[],
  ) {
    for (const [name, queue] of Object.entries(queues)) {
      const ids = new Set(
        wanted.filter((job) => job.queue === name).map((job) => job.id),
      );
      try {
        for (const { key, next } of await queue.getJobSchedulers()) {
          if (ids.has(key)) continue;
          if (await queue.removeJobScheduler(key))
            this.logger.log(`Removed dropped scheduler ${key} from ${name}`);
          // BullMQ deletes only a delayed next run; one already waiting stays.
          await queue.remove(`repeat:${key}:${next}`);
        }
      } catch (error) {
        this.logger.error(
          `Failed to remove dropped schedulers from ${name}: ${reason(error)}`,
        );
      }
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
