import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';
import { OgImageStore } from './og-image.store';
import { OgRenderRunner } from './og-render';
import { OgRenderer } from './og-renderer';
import { OG_TYPES, OgTypeRegistry, type OgTypeDefinition } from './og-type';
import {
  OG_QUEUE,
  OG_RENDER_JOB,
  OG_SWEEP_JOB,
  type OgRenderJob,
  type OgSweepJob,
} from './queue';

export const ogSweepSchedulerId = (type: string) => `og-sweep-${type}`;

/** The slice of a BullMQ queue the sweep scheduler uses. */
export type OgScheduledQueue = Pick<Queue, 'upsertJobScheduler'>;

/** Upserts one recurring sweep per registered type that declares a cadence. */
export async function scheduleOgSweeps(
  queue: OgScheduledQueue,
  types: readonly OgTypeDefinition<any>[],
) {
  const scheduled: string[] = [];
  for (const definition of types) {
    const sweep = definition.cadence.sweep;
    if (!sweep) continue;
    await queue.upsertJobScheduler(
      ogSweepSchedulerId(definition.type),
      { pattern: sweep.pattern },
      {
        name: OG_SWEEP_JOB,
        data: { type: definition.type } satisfies OgSweepJob,
        opts: { removeOnComplete: 10, removeOnFail: 10 },
      },
    );
    scheduled.push(definition.type);
  }
  return scheduled;
}

/** Renders OG images for any registered type (#793); per-type logic lives in the registry. */
@Injectable()
@Processor(OG_QUEUE, { concurrency: 2 })
export class OgImagesWorker extends WorkerHost implements OnModuleInit {
  private readonly logger = new Logger(OgImagesWorker.name);
  private readonly registry: OgTypeRegistry;
  private readonly runner: OgRenderRunner;

  constructor(
    @Inject(OG_TYPES) types: readonly OgTypeDefinition<any>[],
    @InjectQueue(OG_QUEUE) private readonly queue: Queue,
    store: OgImageStore,
  ) {
    super();
    this.registry = new OgTypeRegistry(types);
    this.runner = new OgRenderRunner(
      this.registry,
      store,
      new OgRenderer(),
      queue as never,
    );
  }

  async onModuleInit() {
    try {
      const types = await scheduleOgSweeps(this.queue, this.registry.list());
      if (types.length)
        this.logger.log(`Scheduled OG sweeps: ${types.join(', ')}`);
    } catch (error) {
      this.logger.error(
        `Failed to schedule OG sweeps: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async process(job: Job) {
    if (job.name === OG_SWEEP_JOB)
      return this.runner.sweep(job.data as OgSweepJob);
    if (job.name !== OG_RENDER_JOB) return { skipped: 'unknown-job' };
    const result = await this.runner.render(job.data as OgRenderJob);
    if ('rendered' in result)
      this.logger.log(JSON.stringify({ action: 'og_rendered', ...result }));
    return result;
  }
}
