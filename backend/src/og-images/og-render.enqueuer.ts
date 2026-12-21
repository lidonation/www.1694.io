import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { enqueueOgRender, OG_QUEUE } from './queue';

/**
 * What backend sync jobs call when a public object changes (#793). The queue
 * collapses repeated calls per object, so calling on every change is fine; a
 * failed enqueue is logged, never thrown into the caller's sync.
 */
@Injectable()
export class OgRenderEnqueuer {
  private readonly logger = new Logger(OgRenderEnqueuer.name);

  constructor(@InjectQueue(OG_QUEUE) private readonly queue: Queue) {}

  async changed(type: string, id: string, throttleMs?: number) {
    try {
      await enqueueOgRender(this.queue, type, id, {
        throttleMs,
      });
      return true;
    } catch (error) {
      this.logger.warn(
        `OG render for ${type}/${id} not queued: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return false;
    }
  }
}
