import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { redisConnectionOptions } from '../common/redis-connection';
import { handleRuntime, type HandleResult } from './handle-contract';

export type VerifiedHandle = {
  handle: string;
  kind: 'handle' | 'nft_subhandle' | 'drep';
};
type Result = HandleResult<VerifiedHandle>;
type Load = () => Promise<Result>;
type Answer =
  | Extract<Result, { kind: 'unavailable' }>
  | (Exclude<Result, { kind: 'unavailable' }> & {
      checkedAt: number;
      expiresAt: number;
    });
const MINUTE = 60_000;
const TTL = {
  found: 12 * 60 * MINUTE,
  not_found: 24 * 60 * MINUTE,
  unavailable: 10 * MINUTE,
  // Our own shared queue was full and no provider call was made, so a list
  // page fills in within minutes instead of a few rows per ten minutes.
  busy: MINUTE,
};
const BUSY = { kind: 'unavailable', reason: 'busy' } as const;

// A lease replaces the old row during refresh. DEL on index swap also
// revokes the lease, so a late worker cannot restore obsolete ownership.
const CLAIM = `
local current = redis.call('GET', KEYS[1])
if current then
  if string.sub(current,1,1) == ':' then return 0 end
  -- An unreadable row counts as absent so it cannot block lookups until expiry.
  local ok, row = pcall(cjson.decode, current)
  if ok and type(row) == 'table' and tonumber(row.expiresAt) and row.expiresAt > tonumber(ARGV[2]) then
    if ARGV[3] == 'retry' then
      -- Only a busy row is retried early; a provider failure keeps its backoff.
      if not (row.kind == 'unavailable' and row.reason == 'busy') then return current end
    elseif ARGV[3] == 'read' or row.kind == 'unavailable' then
      return current
    end
  end
end
redis.call('SET', KEYS[1], ARGV[1], 'PX', 5000)
return 1`;
const PUBLISH = `
if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[1], ARGV[2], 'PX', ARGV[3])
return 1`;

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : 'unknown error';

@Injectable()
export class HandleCache implements OnModuleDestroy {
  private readonly redis?: Redis;
  private readonly prefix: string;
  private readonly logger = new Logger(HandleCache.name);

  constructor(config: ConfigService) {
    const { enabled, network } = handleRuntime(config);
    if (!enabled || !network) return;
    this.prefix = `ada-handle:{${network}}:lookup:`;
    this.redis = new Redis({
      ...redisConnectionOptions(config, 'cache'),
      lazyConnect: true,
      connectTimeout: 250,
      commandTimeout: 500,
      maxRetriesPerRequest: 0,
      autoResendUnfulfilledCommands: false,
      retryStrategy: (attempt) => Math.min(attempt * 100, 1000),
    });
    this.redis.on('error', () => {});
  }

  /** Use the canonical holder or typed DRep credential, never a display alias. */
  lookup(id: string, load: Load): Promise<Answer> {
    return this.read(id, load, 'read');
  }

  /** Recheck verified ownership even when the previous answer is still fresh. */
  refresh(id: string, load: Load): Promise<Answer> {
    return this.read(id, load, 'refresh');
  }

  /** Reload an address whose last attempt found the shared queue full. */
  retry(id: string, load: Load): Promise<Answer> {
    return this.read(id, load, 'retry');
  }

  /** After a complete swap, pass added, removed and changed credentials.
   * Propagate errors so the publisher can retry the idempotent eviction. */
  async invalidateDReps(ids: readonly string[]): Promise<void> {
    if (!this.redis) return;
    for (let i = 0; i < ids.length; i += 500) {
      await this.redis.del(
        ...ids.slice(i, i + 500).map((id) => this.prefix + id),
      );
    }
  }

  private async read(
    id: string,
    load: Load,
    mode: 'read' | 'refresh' | 'retry',
  ): Promise<Answer> {
    if (!this.redis) return { kind: 'unavailable', reason: 'disabled' };
    const key = this.prefix + id;
    const token = `:${randomUUID()}`;
    const deadline = performance.now() + 5000;
    try {
      do {
        const claim = await this.redis.eval(
          CLAIM,
          1,
          key,
          token,
          Date.now(),
          mode,
        );
        if (typeof claim === 'string') {
          const row = JSON.parse(claim) as Answer;
          return row.kind === 'unavailable'
            ? { kind: row.kind, reason: row.reason }
            : row;
        }
        if (claim === 1) return await this.populate(key, token, load);
        mode = 'read';
        await sleep(50);
      } while (performance.now() < deadline);
      return BUSY;
    } catch (error) {
      this.logger.warn(`Handle cache unavailable: ${errorMessage(error)}`);
      return { kind: 'unavailable', reason: 'queue_unavailable' };
    }
  }

  private async populate(
    key: string,
    token: string,
    load: Load,
  ): Promise<Answer> {
    let answer: Result;
    try {
      answer = await load();
    } catch (error) {
      this.logger.warn(`Handle lookup failed: ${errorMessage(error)}`);
      answer = { kind: 'unavailable', reason: 'upstream' };
    }
    const checkedAt = Date.now();
    const ttl =
      answer.kind === 'unavailable' && answer.reason === 'busy'
        ? TTL.busy
        : TTL[answer.kind];
    const row = { ...answer, checkedAt, expiresAt: checkedAt + ttl };
    const published = await this.redis.eval(
      PUBLISH,
      1,
      key,
      token,
      JSON.stringify(row),
      ttl,
    );
    if (published !== 1) return BUSY;
    return answer.kind === 'unavailable' ? answer : row;
  }

  onModuleDestroy() {
    this.redis?.disconnect();
  }
}
