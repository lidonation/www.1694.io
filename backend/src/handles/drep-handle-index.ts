import { randomUUID } from 'node:crypto';
import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { redisConnectionOptions } from '../common/redis-connection';
import {
  buildDrepHandleMappings,
  canonicalDrepId,
} from './drep-handle-mappings';
import { HandleClient } from './handle-client';
import { HandleResult, handleRuntime } from './handle-contract';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_AGE_MS = 2 * DAY_MS;
const RETRY_MS = 10 * 60 * 1000;
const CHECK_MS = 60 * 1000;

// A fresh snapshot or active lease suppresses a refresh across all replicas.
const ACQUIRE = `
if redis.call('PTTL', KEYS[1]) > tonumber(ARGV[3]) then return 0 end
if redis.call('SET', KEYS[2], ARGV[1], 'PX', ARGV[2], 'NX') then return 1 end
return 0
`;

// Build a replacement first; an expired worker or a staging error cannot
// replace the live snapshot. All keys share the network's Redis hash tag.
const PUBLISH = `
if redis.call('GET', KEYS[2]) ~= ARGV[1] then return 0 end
redis.call('HSET', KEYS[3], 'checkedAt', ARGV[3])
redis.call('PEXPIRE', KEYS[3], ARGV[2])
for i = 4, #ARGV, 200 do
  redis.call('HSET', KEYS[3], unpack(ARGV, i, math.min(i + 199, #ARGV)))
end
redis.call('RENAME', KEYS[3], KEYS[1])
redis.call('DEL', KEYS[2])
return 1
`;

export interface DrepHandleMatch {
  handle: string;
  kind: 'drep';
  checkedAt: string;
}

@Injectable()
export class DrepHandleIndex implements OnModuleInit, OnModuleDestroy {
  private readonly redis?: Redis;
  private readonly snapshot?: string;
  private readonly logger = new Logger(DrepHandleIndex.name);
  private timer?: ReturnType<typeof setInterval>;

  constructor(
    config: ConfigService,
    @Inject(HandleClient)
    private readonly client: Pick<HandleClient, 'getDrepSubhandles'>,
  ) {
    const { enabled, network } = handleRuntime(config);
    if (!enabled || !network) return;
    this.snapshot = `ada-handle:{${network}}:drep-index:v1`;
    this.redis = new Redis({
      ...redisConnectionOptions(config, 'cache'),
      connectTimeout: 250,
      commandTimeout: 1000,
      maxRetriesPerRequest: 0,
      autoResendUnfulfilledCommands: false,
      lazyConnect: true,
    });
    this.redis.on('error', () => {});
  }

  onModuleInit() {
    if (!this.redis) return;
    void this.refresh();
    this.timer = setInterval(() => void this.refresh(), CHECK_MS).unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.redis?.disconnect();
  }

  async lookup(drepId: string): Promise<HandleResult<DrepHandleMatch>> {
    if (!this.redis || !this.snapshot)
      return { kind: 'unavailable', reason: 'disabled' };
    const id = canonicalDrepId(drepId);
    if (!id) return { kind: 'unavailable', reason: 'invalid_identifier' };
    try {
      const [checkedAt, handle] = await this.redis.hmget(
        this.snapshot,
        'checkedAt',
        id,
      );
      if (!checkedAt) return { kind: 'unavailable', reason: 'upstream' };
      if (!handle) return { kind: 'not_found' };
      return { kind: 'found', value: { handle, kind: 'drep', checkedAt } };
    } catch {
      return { kind: 'unavailable', reason: 'queue_unavailable' };
    }
  }

  async refresh(): Promise<void> {
    if (!this.redis || !this.snapshot) return;
    const lease = `${this.snapshot}:refresh`;
    const token = randomUUID();
    try {
      const acquired = await this.redis.eval(
        ACQUIRE,
        2,
        this.snapshot,
        lease,
        token,
        RETRY_MS,
        MAX_AGE_MS - DAY_MS,
      );
      if (acquired !== 1) return;
      const result = await this.client.getDrepSubhandles();
      if (result.kind !== 'found') {
        this.logger.warn({
          event: 'drep_handle_refresh_failed',
          reason: result.kind === 'unavailable' ? result.reason : result.kind,
        });
        return;
      }
      const mappings = buildDrepHandleMappings(result.value);
      await this.redis.eval(
        PUBLISH,
        3,
        this.snapshot,
        lease,
        `${this.snapshot}:staged:${token}`,
        token,
        MAX_AGE_MS,
        new Date().toISOString(),
        ...Object.entries(mappings).flat(),
      );
    } catch {
      this.logger.warn({
        event: 'drep_handle_refresh_failed',
        reason: 'index_unavailable',
      });
    }
  }
}
