import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { Job, Queue, WorkerOptions } from 'bullmq';
import { WORKER_METRICS } from '../queue.constants';
import { RecurringRuns } from '../queues/recurring-runs';
import { OgImageStore } from './og-image.store';
import { OgWatchState } from './og-watch.state';
import { OgRenderRunner } from './og-render';
import { OgRenderer } from './og-renderer';
import { OG_TYPES, OgTypeRegistry, type OgTypeDefinition } from './og-type';
import {
  OG_CLEANUP_JOB,
  OG_DEFAULT_LOCALE,
  OG_LOCALES,
  OG_QUEUE,
  OG_RENDER_JOB,
  OG_SWEEP_JOB,
  type OgLocale,
  type OgRenderJob,
  type OgSweepJob,
} from './queue';

export const OG_WORKER_OPTIONS = {
  concurrency: 2,
  metrics: WORKER_METRICS,
} satisfies Partial<WorkerOptions>;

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

/** Daily, clear of the sweeps that leave replaced images behind. */
export const OG_CLEANUP_PATTERN = '50 4 * * *';

export const scheduleOgCleanup = (queue: OgScheduledQueue) =>
  queue.upsertJobScheduler(
    OG_CLEANUP_JOB,
    { pattern: OG_CLEANUP_PATTERN },
    {
      name: OG_CLEANUP_JOB,
      opts: { removeOnComplete: 10, removeOnFail: 10 },
    },
  );

/** Off, the daily cleanup only reports what it would delete. */
export const ogCleanupDeletes = (
  enabled = process.env.OG_CLEANUP_DELETES_ENABLED,
) => enabled === 'true';

/** Languages drawn besides English: all of them when enabled, else none. */
export const ogTranslations = (
  enabled = process.env.OG_TRANSLATIONS_ENABLED,
): OgLocale[] =>
  enabled === 'true'
    ? OG_LOCALES.filter((locale) => locale !== OG_DEFAULT_LOCALE)
    : [];

/** Renders OG images for any registered type (#793); per-type logic lives in the registry. */
@Injectable()
@Processor(OG_QUEUE, OG_WORKER_OPTIONS)
export class OgImagesWorker extends WorkerHost implements OnModuleInit {
  private readonly logger = new Logger(OgImagesWorker.name);
  private readonly registry: OgTypeRegistry;
  private readonly runner: OgRenderRunner;

  constructor(
    @Inject(OG_TYPES) types: readonly OgTypeDefinition<any>[],
    @InjectQueue(OG_QUEUE) private readonly queue: Queue,
    private readonly store: OgImageStore,
    private readonly runs: RecurringRuns,
    epochs: OgWatchState,
  ) {
    super();
    this.registry = new OgTypeRegistry(types);
    this.runner = new OgRenderRunner(
      this.registry,
      store,
      new OgRenderer(),
      queue as never,
      ogTranslations(),
      epochs,
    );
  }

  async onModuleInit() {
    for (const { type, cadence } of this.registry.list())
      if (cadence.sweep)
        this.runs.watch(OG_QUEUE, ogSweepSchedulerId(type), {
          pattern: cadence.sweep.pattern,
        });
    this.runs.watch(OG_QUEUE, OG_CLEANUP_JOB, { pattern: OG_CLEANUP_PATTERN });
    try {
      const types = await scheduleOgSweeps(this.queue, this.registry.list());
      if (types.length)
        this.logger.log(`Scheduled OG sweeps: ${types.join(', ')}`);
      await scheduleOgCleanup(this.queue);
    } catch (error) {
      this.logger.error(
        `Failed to schedule OG jobs: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async process(job: Job) {
    if (job.name === OG_SWEEP_JOB)
      return this.runner.sweep(job.data as OgSweepJob);
    if (job.name === OG_CLEANUP_JOB) {
      const report = await this.store.cleanup({ deletes: ogCleanupDeletes() });
      this.logger.log(JSON.stringify({ action: 'og_cleanup', ...report }));
      return report;
    }
    if (job.name !== OG_RENDER_JOB)
      throw new Error(`Unknown og-images job: ${job.name}`);
    const result = await this.runner.render(job.data as OgRenderJob);
    // A backfill of finished objects draws translations only.
    if ('rendered' in result || result.translated)
      this.logger.log(JSON.stringify({ action: 'og_rendered', ...result }));
    return result;
  }
}
