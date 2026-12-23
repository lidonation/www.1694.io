import { WorkerHost } from '@nestjs/bullmq';
import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { DiscoveryService } from '@nestjs/core';
import { defaultRepeatStrategy, type Job, type Worker } from 'bullmq';
import type Redis from 'ioredis';

export const RECURRING_RUNS_REDIS = Symbol('RECURRING_RUNS_REDIS');
const LAST_SUCCESS_KEY = 'recurring-jobs:last-success';
/** Enough runs to cross the nightly or weekend pause of a frequent schedule. */
const RUNS_COMPARED = 500;

export type Schedule = { pattern?: string; every?: number };
export type RecurringRun = {
  queue: string;
  id: string;
  /** The longest time its schedule leaves between two runs. */
  gapSeconds: number;
};

export function longestGapSeconds({ pattern, every }: Schedule): number {
  if (every !== undefined) return every / 1000;
  let longest = 0;
  let previous: number | undefined;
  let at = Date.now();
  for (let run = 0; run < RUNS_COMPARED; run++) {
    const next = defaultRepeatStrategy(at, { pattern, tz: 'UTC' });
    if (next === undefined) break;
    if (previous !== undefined) longest = Math.max(longest, next - previous);
    previous = at = next;
  }
  return longest / 1000;
}

const field = (queue: string, id: string) => `${queue}/${id}`;

/**
 * When each recurring job last did its work (#807). Kept outside BullMQ, whose
 * completed list is trimmed per queue, so frequent jobs push out rare ones.
 */
@Injectable()
export class RecurringRuns implements OnApplicationBootstrap {
  private readonly logger = new Logger(RecurringRuns.name);
  private readonly watched = new Map<string, RecurringRun>();

  constructor(
    @Inject(RECURRING_RUNS_REDIS) private readonly redis: Redis,
    private readonly discovery: DiscoveryService,
  ) {}

  onApplicationBootstrap() {
    for (const { instance } of this.discovery.getProviders())
      if (instance instanceof WorkerHost) this.follow(instance.worker);
  }

  /** Call before scheduling, so a schedule that fails to register is reported as overdue. */
  watch(queue: string, id: string, schedule: Schedule) {
    this.watched.set(field(queue, id), {
      queue,
      id,
      gapSeconds: longestGapSeconds(schedule),
    });
  }

  async forget(queue: string, id: string) {
    this.watched.delete(field(queue, id));
    await this.redis.hdel(LAST_SUCCESS_KEY, field(queue, id));
  }

  follow(worker: Pick<Worker, 'name' | 'on'>) {
    worker.on('completed', (job: Job) => {
      if (!job.repeatJobKey) return;
      this.redis
        .hset(
          LAST_SUCCESS_KEY,
          field(worker.name, job.repeatJobKey),
          job.finishedOn ?? Date.now(),
        )
        .catch((error: Error) =>
          this.logger.warn(
            `Could not save the last run of ${job.repeatJobKey}: ${error.message}`,
          ),
        );
    });
  }

  async read(
    now = Date.now(),
  ): Promise<(RecurringRun & { lastSuccess: number })[]> {
    const saved = await this.redis.hgetall(LAST_SUCCESS_KEY);
    return Promise.all(
      [...this.watched].map(async ([key, run]) => {
        if (!saved[key]) await this.redis.hsetnx(LAST_SUCCESS_KEY, key, now);
        return { ...run, lastSuccess: Number(saved[key] ?? now) };
      }),
    );
  }
}
