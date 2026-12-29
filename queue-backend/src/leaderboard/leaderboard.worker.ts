import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, OnModuleInit } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { WORKER_METRICS } from '../queue.constants';
import { Queues } from '../queue.types';
import { queueBootRun } from '../queues/boot-run';
import { PERIODS, readStats } from './leaderboard.source';
import { LeaderboardStore } from './leaderboard.store';

/** `fetch` says only "fetch failed" and keeps the reason in the cause. */
function reason(error: Error) {
  const cause = error.cause as { code?: string; message?: string } | undefined;
  const detail = cause?.code ?? cause?.message;
  return detail ? `${error.message} (${detail})` : error.message;
}

/** App transactions and ranks from the cardano.org leaderboard: docs/specs/889-app-leaderboard.md. */
@Processor(Queues.APP_LEADERBOARD, { metrics: WORKER_METRICS })
export class LeaderboardWorker extends WorkerHost implements OnModuleInit {
  private readonly logger = new Logger(LeaderboardWorker.name);

  constructor(
    private readonly store: LeaderboardStore,
    @InjectQueue(Queues.APP_LEADERBOARD) private readonly queue: Queue,
  ) {
    super();
  }

  /** One run at boot, so the first 365-day figures do not wait a day. */
  async onModuleInit() {
    await queueBootRun(this.queue, this.logger, {
      job: 'app-leaderboard-job',
      id: 'app-leaderboard-boot',
      delay: 60_000,
    });
  }

  /** Each file is saved on its own, so a broken one does not hold back the other. */
  async process() {
    const startedAt = new Date();
    const saved: Record<string, string> = {};
    const failed: string[] = [];
    for (const period of PERIODS)
      try {
        const snapshot = await readStats(period, startedAt);
        await this.store.save(snapshot, startedAt);
        saved[period.file] = snapshot.generatedOn;
      } catch (error) {
        failed.push(`${period.file}: ${reason(error as Error).slice(0, 300)}`);
      }
    if (failed.length) {
      const message = `The cardano.org leaderboard was not saved, keeping the last figures: ${failed.join('; ')}`;
      this.logger.error(message);
      throw new Error(message);
    }
    return saved;
  }
}
