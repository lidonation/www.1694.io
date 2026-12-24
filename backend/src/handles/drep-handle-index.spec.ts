import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { redisDb } from '../common/redis-connection';
import { DrepHandleIndex } from './drep-handle-index';
import { canonicalDrepId } from './drep-handle-mappings';

const localPort = process.env.ADA_HANDLE_TEST_REDIS_PORT;
const host = localPort ? '127.0.0.1' : process.env.QUOTA_TEST_REDIS_HOST;
const port = localPort ?? process.env.QUOTA_TEST_REDIS_PORT;
const drep = 'drep1yfz7u9gkttlw33lqzjpzaf3q4fsdyzkklt3q6zsu2zuew4q9mqedy';
const alias = 'drep1ghhp29j6lm5v0cq5sgh2vg92vrfq44h6ugxs58zshxt4gc9yyy4';
const snapshot = 'ada-handle:{preview}:drep-index:v1';

const index = (enabled = 'true', redisPort = port) =>
  new DrepHandleIndex(
    new ConfigService({
      CARDANO_NETWORK: 'preview',
      ADA_HANDLE_ENABLED: enabled,
      REDIS_HOST: host ?? '127.0.0.1',
      REDIS_PORT: redisPort,
      REDIS_PASSWORD: '',
    }),
  );

it('answers disabled while the Handle API is switched off', async () => {
  await expect(index('false').lookup(drep)).resolves.toEqual({
    kind: 'unavailable',
    reason: 'disabled',
  });
});

it('answers unavailable while Redis is down', async () => {
  const down = index('true', '1');
  await expect(down.lookup(drep)).resolves.toEqual({
    kind: 'unavailable',
    reason: 'queue_unavailable',
  });
  down.onModuleDestroy();
});

describe.skipIf(!host || !port)('DRep handle lookup (Redis)', () => {
  let redis: Redis;
  let lookups: DrepHandleIndex;
  beforeEach(async () => {
    redis = new Redis({
      host,
      port: Number(port),
      db: redisDb(new ConfigService(), 'cache'),
    });
    lookups = index();
    await redis.del(snapshot);
  });
  afterEach(async () => {
    await redis.del(snapshot);
    redis.disconnect();
    lookups.onModuleDestroy();
  });

  it('reads the last snapshot the queue wrote, by any form of the DRep ID', async () => {
    const checkedAt = '2026-12-23T00:00:00.000Z';
    await redis.hset(snapshot, {
      checkedAt,
      [canonicalDrepId(drep)]: 'alpha@drep',
    });
    for (const id of [drep, alias])
      await expect(lookups.lookup(id)).resolves.toEqual({
        kind: 'found',
        value: { handle: 'alpha@drep', kind: 'drep', checkedAt },
      });
    await redis.hdel(snapshot, canonicalDrepId(drep));
    await expect(lookups.lookup(drep)).resolves.toEqual({ kind: 'not_found' });
  });

  it('still answers when the queue has never written a snapshot', async () => {
    await expect(lookups.lookup(drep)).resolves.toEqual({
      kind: 'unavailable',
      reason: 'upstream',
    });
  });
});
