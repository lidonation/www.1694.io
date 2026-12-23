import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { WORKER_METRICS } from '../queue.constants';
import { Queues } from '../queue.types';

@Injectable()
@Processor(Queues.BUDGET_SNAPSHOTS, { metrics: WORKER_METRICS })
export class BudgetSnapshotWorker extends WorkerHost {
  constructor(@InjectDataSource('default') private readonly db: DataSource) {
    super();
  }
  async process(): Promise<{ published: number }> {
    // SQL transaction + SKIP LOCKED publishes all polls or none. It never samples live data.
    const [result]: { published: number }[] = await this.db.query(
      'SELECT finalize_budget_cycle_snapshots(50) AS published',
    );
    return result;
  }
}
