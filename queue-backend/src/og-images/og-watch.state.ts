import { Inject, Injectable } from '@nestjs/common';
import type Redis from 'ioredis';
import { RECURRING_RUNS_REDIS } from '../queues/recurring-runs';

const SEEN_KEY = 'og-watch:seen';
const SWEPT_EPOCH_KEY = 'og-watch:swept-epoch';

/** What a watcher last saw: a fingerprint per object id. */
export type OgPrints = ReadonlyMap<string, string>;

/**
 * What the share image watchers and epoch sweeps remember between runs (#813).
 * It is kept in Redis, so every queue pod compares against the same view and a
 * restart continues from it.
 */
@Injectable()
export class OgWatchState {
  constructor(@Inject(RECURRING_RUNS_REDIS) private readonly redis: Redis) {}

  /** Null until the first run has saved a view; an empty view is not null. */
  async seen(type: string): Promise<OgPrints | null> {
    const saved = await this.redis.hget(SEEN_KEY, type);
    return saved === null
      ? null
      : new Map(Object.entries(JSON.parse(saved) as Record<string, string>));
  }

  async saveSeen(type: string, prints: OgPrints) {
    await this.redis.hset(
      SEEN_KEY,
      type,
      JSON.stringify(Object.fromEntries(prints)),
    );
  }

  async sweptEpoch(type: string): Promise<number | null> {
    const saved = await this.redis.hget(SWEPT_EPOCH_KEY, type);
    return saved === null ? null : Number(saved);
  }

  async saveSweptEpoch(type: string, epoch: number) {
    await this.redis.hset(SWEPT_EPOCH_KEY, type, epoch);
  }
}
