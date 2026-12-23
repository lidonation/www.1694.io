import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Injectable } from '@nestjs/common';
import type { Job } from 'bullmq';
import { WORKER_METRICS } from '../../queue.constants';
import { Queues } from '../../queue.types';
import { OgWatchState } from '../og-watch.state';
import { OG_QUEUE, type OgRenderQueue } from '../queue';
import { OG_WATCHES, runOgWatch, type OgWatch } from './og-watch';

export const ogWatchJob = (type: string) => `og-watch-${type}`;

/** Runs the share image watchers (#813); renders go to the share image queue. */
@Injectable()
@Processor(Queues.OG_WATCH, { metrics: WORKER_METRICS })
export class OgWatchWorker extends WorkerHost {
  constructor(
    @Inject(OG_WATCHES) private readonly watches: readonly OgWatch[],
    @InjectQueue(OG_QUEUE) private readonly renders: OgRenderQueue,
    private readonly state: OgWatchState,
  ) {
    super();
  }

  async process(job: Job) {
    const watch = this.watches.find(
      ({ type }) => ogWatchJob(type) === job.name,
    );
    if (!watch) throw new Error(`Unknown share image watcher: ${job.name}`);
    return runOgWatch(watch, this.state, this.renders);
  }
}
