import { Processor, WorkerHost } from '@nestjs/bullmq';
import { DataSource } from 'typeorm';
import { WORKER_METRICS } from '../queue.constants';
import { Queues } from '../queue.types';
import { failureReasons } from './failure-reasons';
import { reconcileBudgetPublications } from './shared/uploads/budget-publications';

/** Ties images to published budget comments when the API was cut off before it could. */
@Processor(Queues.BUDGET_UPLOAD_RECOVERY, { metrics: WORKER_METRICS })
export class BudgetUploadRecovery extends WorkerHost {
  constructor(private readonly db: DataSource) {
    super();
  }

  async process() {
    const { reconciled, failures } = await reconcileBudgetPublications(this.db);
    if (failures.length)
      throw new Error(
        `${failures.length} of ${reconciled + failures.length} budget comments could not be reconciled (${failureReasons(failures)}). ${reconciled} were reconciled.`,
      );
    return { reconciled };
  }
}
