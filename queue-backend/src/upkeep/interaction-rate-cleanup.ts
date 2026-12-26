import { Processor, WorkerHost } from '@nestjs/bullmq';
import { DataSource } from 'typeorm';
import { WORKER_METRICS } from '../queue.constants';
import { Queues } from '../queue.types';

/** Removes the response and reaction counts that no longer limit anyone. */
@Processor(Queues.INTERACTION_RATE_CLEANUP, { metrics: WORKER_METRICS })
export class InteractionRateCleanup extends WorkerHost {
  constructor(private readonly db: DataSource) {
    super();
  }

  async process() {
    const [, removed] = await this.db.query<[unknown[], number]>(
      `DELETE FROM interaction_rate_event WHERE "createdAt"<=clock_timestamp()-interval '60 seconds'`,
    );
    return { removed };
  }
}
