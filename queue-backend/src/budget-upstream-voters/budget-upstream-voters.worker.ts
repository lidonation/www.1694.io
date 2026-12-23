import { budgetUpstreamSyncEnabled } from '../budget-upstream/sync-enabled';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { DelayedError, Job } from 'bullmq';
import { ProviderDeferred } from '../blockfrost/request-budget';
import { LOCK_DURATION_MEDIUM, WORKER_METRICS } from '../queue.constants';
import { Queues } from '../queue.types';
import {
  BudgetUpstreamVotersStore,
  type VoterPassProgress,
} from './budget-upstream-voters.store';

@Injectable()
@Processor(Queues.BUDGET_UPSTREAM_VOTERS, {
  lockDuration: LOCK_DURATION_MEDIUM,
  metrics: WORKER_METRICS,
})
export class BudgetUpstreamVotersWorker extends WorkerHost {
  constructor(private readonly store: BudgetUpstreamVotersStore) {
    super();
  }

  async process(job: Job, token?: string) {
    if (!budgetUpstreamSyncEnabled()) return { skipped: 'switched-off' };
    const progress =
      typeof job.progress === 'object' && 'revision' in job.progress
        ? (job.progress as VoterPassProgress)
        : undefined;
    try {
      const result = await this.store.run(progress, (state) =>
        job.updateProgress(state),
      );
      if (progress) await job.updateProgress(100);
      return result;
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
