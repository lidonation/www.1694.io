import { randomUUID } from 'node:crypto';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { redisConnection } from '../common/redis-connection';
import { WORKER_METRICS } from '../queue.constants';
import { Queues } from '../queue.types';
import { HandleClient } from './shared/handles/handle-client';
import { handleRuntime } from './shared/handles/handle-contract';
import { buildDrepHandleMappings } from './shared/handles/drep-handle-mappings';
import { drepHandleSnapshotKey } from './shared/handles/drep-handle-snapshot';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_AGE_MS = 2 * DAY_MS;
const RETRY_MS = 10 * 60 * 1000;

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

/** Refreshes the DRep handle snapshot once a day; a failed refresh waits ten minutes. */
@Processor(Queues.DREP_HANDLES, { metrics: WORKER_METRICS })
export class DrepHandles extends WorkerHost implements OnModuleDestroy {
  private readonly redis?: Redis;
  private readonly snapshot?: string;

  constructor(
    config: ConfigService,
    @Inject(HandleClient)
    private readonly client: Pick<HandleClient, 'getDrepSubhandles'>,
  ) {
    super();
    const { enabled, network } = handleRuntime(config);
    if (!enabled || !network) return;
    this.snapshot = drepHandleSnapshotKey(network);
    this.redis = new Redis({
      ...redisConnection(config, 'cache'),
      connectTimeout: 1000,
      commandTimeout: 5000,
      maxRetriesPerRequest: 0,
      lazyConnect: true,
    });
    // Each command reports its own failure.
    this.redis.on('error', () => undefined);
  }

  onModuleDestroy() {
    this.redis?.disconnect();
  }

  async process() {
    if (!this.redis || !this.snapshot) return { skipped: 'switched-off' };
    const lease = `${this.snapshot}:refresh`;
    const token = randomUUID();
    const acquired = await this.redis.eval(
      ACQUIRE,
      2,
      this.snapshot,
      lease,
      token,
      RETRY_MS,
      MAX_AGE_MS - DAY_MS,
    );
    if (acquired !== 1) return { refreshed: false };
    const list = await this.client.getDrepSubhandles();
    if (list.kind !== 'found')
      throw new Error(
        `The DRep handle list could not be read (${list.kind === 'unavailable' ? list.reason : list.kind})`,
      );
    const mappings = Object.entries(buildDrepHandleMappings(list.value));
    const published = await this.redis.eval(
      PUBLISH,
      3,
      this.snapshot,
      lease,
      `${this.snapshot}:staged:${token}`,
      token,
      MAX_AGE_MS,
      new Date().toISOString(),
      ...mappings.flat(),
    );
    if (published !== 1)
      throw new Error('The DRep handle refresh lost its lease');
    return { refreshed: true, handles: mappings.length };
  }
}
