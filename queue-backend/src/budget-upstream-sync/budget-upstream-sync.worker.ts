import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { DelayedError, Job } from 'bullmq';
import { ProviderDeferred } from '../blockfrost/request-budget';
import { Queues } from '../queue.types';
import { BudgetUpstreamSyncStore } from './budget-upstream-sync.store';

@Injectable()
@Processor(Queues.BUDGET_UPSTREAM_SYNC)
export class BudgetUpstreamSyncWorker extends WorkerHost {
  constructor(private readonly store: BudgetUpstreamSyncStore) {
    super();
  }

  async process(job: Job, token?: string) {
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
    try {
      return await this.store.run(completed, (key) =>
        job.updateProgress({ completed: [...completed, key] }),
      );
    } catch (error) {
      if (!(error instanceof ProviderDeferred) || !token) throw error;
      await job.moveToDelayed(
        Math.max(Date.now() + 1000, error.retryAt),
        token,
      );
      throw new DelayedError();
    }
  }
}
