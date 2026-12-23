import { BudgetSyncAlertService } from './budget-sync-alert.service';
import { budgetUpstreamSyncEnabled } from '../budget-upstream/sync-enabled';
import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { DelayedError, Job, Queue } from 'bullmq';
import { ProviderDeferred } from '../blockfrost/request-budget';
import { WORKER_METRICS } from '../queue.constants';
import { Queues } from '../queue.types';
import { BudgetUpstreamSyncStore } from './budget-upstream-sync.store';

@Injectable()
@Processor(Queues.BUDGET_UPSTREAM_SYNC, { metrics: WORKER_METRICS })
export class BudgetUpstreamSyncWorker extends WorkerHost {
  constructor(
    private readonly store: BudgetUpstreamSyncStore,
    @InjectQueue(Queues.BUDGET_UPSTREAM_VOTERS) private readonly voters: Queue,
    private readonly alerts: BudgetSyncAlertService,
  ) {
    super();
  }

  async process(job: Job, token?: string) {
    if (!budgetUpstreamSyncEnabled()) return { skipped: 'switched-off' };
    const progress = job.progress;
    const completed = new Set<string>(
      progress &&
        typeof progress === 'object' &&
        'completed' in progress &&
        Array.isArray(progress.completed)
        ? progress.completed.filter(
            (key): key is string => typeof key === 'string',
          )
        : [],
    );
    let result: Awaited<ReturnType<BudgetUpstreamSyncStore['run']>>;
    try {
      result = await this.store.run(completed, (key) =>
        job.updateProgress({ completed: [...completed, key] }),
      );
    } catch (error) {
      if (error instanceof ProviderDeferred) {
        if (!token) throw error;
        await job.moveToDelayed(
          Math.max(Date.now() + 1000, error.retryAt),
          token,
        );
        throw new DelayedError();
      }
      // A broken cycle must not starve other cycles that synced successfully.
      if (completed.size) await this.enqueueVoters(job);
      throw error;
    } finally {
      await this.alerts.report();
    }
    if (result.completed) await this.enqueueVoters(job);
    return result;
  }

  private async enqueueVoters(job: Job) {
    // Repeatable parent IDs contain colons, which BullMQ reserves in custom IDs.
    const parent = Buffer.from(job.id ?? String(job.timestamp)).toString(
      'base64url',
    );
    await this.voters.add(
      Queues.BUDGET_UPSTREAM_VOTERS,
      {},
      { jobId: `voters-${parent}` },
    );
  }
}
