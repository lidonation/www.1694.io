import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, OnModuleInit } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { errorReason } from '../common/error-reason';
import { mapBounded } from '../governance-core/governance/gateway-actions';
import { WORKER_METRICS } from '../queue.constants';
import { Queues } from '../queue.types';
import { queueBootRun } from '../queues/boot-run';
import { readEntity } from './catalyst.source';
import { CatalystStore } from './catalyst.store';
import { catalystSlugs } from './shared/catalyst-groups';

const CONCURRENCY = 6;

/** The Project Catalyst proposals of every entity: docs/specs/914-saved-catalyst-awards.md. */
@Processor(Queues.CATALYST_PROPOSALS, { metrics: WORKER_METRICS })
export class CatalystWorker extends WorkerHost implements OnModuleInit {
  private readonly logger = new Logger(CatalystWorker.name);

  constructor(
    private readonly store: CatalystStore,
    @InjectQueue(Queues.CATALYST_PROPOSALS) private readonly queue: Queue,
  ) {
    super();
  }

  /** One run at boot, so newly linked proposals do not wait a day. */
  async onModuleInit() {
    await queueBootRun(this.queue, this.logger, {
      job: 'catalyst-proposals-job',
      id: 'catalyst-proposals-boot',
      delay: 60_000,
    });
  }

  /** Each entity is saved on its own, so one that cannot be read does not hold back the others. */
  async process() {
    const readAt = new Date();
    const failed = new Map<string, string[]>();
    const missing: string[] = [];
    await mapBounded(
      [...catalystSlugs],
      async (slug) => {
        try {
          const reading = await readEntity(slug);
          await this.store.save(reading, readAt);
          if (reading.missing.length)
            missing.push(`${slug} (${reading.missing.length})`);
        } catch (error) {
          const reason = errorReason(error as Error).slice(0, 200);
          failed.set(reason, [...(failed.get(reason) ?? []), slug]);
        }
      },
      CONCURRENCY,
    );
    if (missing.length)
      this.logger.warn(
        `Catalyst Explorer does not have linked proposals of ${missing.join(', ')}`,
      );
    if (failed.size) {
      const reasons = [...failed].map(
        ([reason, slugs]) =>
          `${reason} (${slugs.sort().slice(0, 3).join(', ')}${slugs.length > 3 ? ` and ${slugs.length - 3} more` : ''})`,
      );
      const message = `Catalyst proposals were not saved, keeping the last copy: ${reasons.slice(0, 10).join('; ')}`;
      this.logger.error(message);
      throw new Error(message);
    }
    return { entities: catalystSlugs.length };
  }
}
