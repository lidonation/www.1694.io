import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { redisConnectionOptions } from '../common/redis-connection';
import { canonicalDrepId } from './drep-handle-mappings';
import { drepHandleSnapshotKey } from '../upkeep/shared/handles/drep-handle-snapshot';
import { HandleResult, handleRuntime } from './handle-contract';

export interface DrepHandleMatch {
  handle: string;
  kind: 'drep';
  checkedAt: string;
}

/** Looks up DRep handles in the snapshot the queue refreshes (#814). */
@Injectable()
export class DrepHandleIndex implements OnModuleDestroy {
  private readonly redis?: Redis;
  private readonly snapshot?: string;

  constructor(config: ConfigService) {
    const { enabled, network } = handleRuntime(config);
    if (!enabled || !network) return;
    this.snapshot = drepHandleSnapshotKey(network);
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

  onModuleDestroy() {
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
}
