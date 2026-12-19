import { setTimeout as sleep } from 'node:timers/promises';
import { Inject, Injectable, OnModuleDestroy, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HandleCache } from './handle-cache';
import { handleRuntime } from './handle-contract';

type Load = Parameters<HandleCache['retry']>[1];

export const BACKFILL_WORKERS = Symbol('BACKFILL_WORKERS');
const MAX_QUEUED = 5000;
const PAUSE_MS = 250;

/**
 * Addresses the shared request queue was too full to take are looked up here,
 * in the background, at whatever pace the shared budget allows. The reader's
 * retry then finds the answer in the cache instead of waiting for a later visit.
 * Per process and in memory: a restart only loses work the next visit redoes.
 */
@Injectable()
export class HandleBackfill implements OnModuleDestroy {
  private readonly queued = new Map<string, Load>();
  private readonly running = new Set<string>();
  private readonly enabled: boolean;
  private workersActive = 0;
  private stopped = false;

  constructor(
    @Inject(ConfigService) config: ConfigService,
    @Inject(HandleCache) private readonly cache: HandleCache,
    @Optional()
    @Inject(BACKFILL_WORKERS)
    private readonly workers: number = 2,
  ) {
    const { enabled, network } = handleRuntime(config);
    this.enabled = enabled && Boolean(network);
  }

  schedule(id: string, load: Load) {
    if (!this.enabled || this.stopped) return;
    if (this.queued.has(id) || this.running.has(id)) return;
    if (this.size() >= MAX_QUEUED) return;
    this.queued.set(id, load);
    // One new worker per address at most: a worker that finds the queue empty
    // returns without awaiting, so a loop here would never end.
    if (this.workersActive < this.workers) void this.work();
  }

  size() {
    return this.queued.size + this.running.size;
  }

  onModuleDestroy() {
    this.stopped = true;
    this.queued.clear();
  }

  private async work() {
    this.workersActive++;
    try {
      while (!this.stopped) {
        const [entry] = this.queued;
        if (!entry) return;
        const [id, load] = entry;
        this.queued.delete(id);
        this.running.add(id);
        let busy = false;
        try {
          const answer = await this.cache.retry(id, load);
          busy = answer.kind === 'unavailable' && answer.reason === 'busy';
        } catch {
          // The cache already logs its own failures; the next visit retries.
        } finally {
          this.running.delete(id);
        }
        if (busy && !this.stopped) {
          this.queued.set(id, load);
          await sleep(PAUSE_MS);
        }
      }
    } finally {
      this.workersActive--;
    }
  }
}
