import { Processor, WorkerHost } from '@nestjs/bullmq';
import { WORKER_METRICS } from '../queue.constants';
import { Queues } from '../queue.types';
import { SurveyPublisher } from './survey-publisher';

/** Every 5 minutes, one run at a time across pods (#809). */
@Processor(Queues.SURVEY_PUBLISHER, { metrics: WORKER_METRICS })
export class SurveyPublisherWorker extends WorkerHost {
  constructor(private readonly publisher: SurveyPublisher) {
    super();
  }

  process() {
    return this.publisher.publish();
  }
}
