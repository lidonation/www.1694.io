import { bech32 } from 'bech32';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { redisDb } from '../common/redis-connection';
import { DrepHandles } from './drep-handles';
import type { HandleClient } from './shared/handles/handle-client';
import { canonicalDrepId } from './shared/handles/drep-handle-mappings';
import { drepHandleSnapshotKey } from './shared/handles/drep-handle-snapshot';

const host = process.env.QUOTA_TEST_REDIS_HOST;
const port = process.env.QUOTA_TEST_REDIS_PORT;
const first = 'drep1yfz7u9gkttlw33lqzjpzaf3q4fsdyzkklt3q6zsu2zuew4q9mqedy';
const second = bech32.encode(
  'drep',
  bech32.toWords([0x23, ...new Array<number>(28).fill(15)]),
);
const row = (name: string, id: string) => ({
  name,
  holder: 'public',
  handle_type: 'nft_subhandle' as const,
  drep: { cip_129: id },
  updated_slot_number: 1,
});
const snapshot = drepHandleSnapshotKey('mainnet');
const lease = `${snapshot}:refresh`;
const day = 86_400_000;

function setup(network: string, enabled = 'true', redisPort = port) {
  const getDrepSubhandles = vi.fn<HandleClient['getDrepSubhandles']>();
  const job = new DrepHandles(
    new ConfigService({
      CARDANO_NETWORK: network,
      ADA_HANDLE_ENABLED: enabled,
      REDIS_HOST: host ?? '127.0.0.1',
      REDIS_PORT: redisPort,
      REDIS_PASSWORD: '',
    }),
    { getDrepSubhandles },
  );
  return { job, getDrepSubhandles };
}

it('skips the run when handles are switched off or the network has none', async () => {
  for (const [network, flag] of [
    ['mainnet', 'false'],
    ['preprod', 'true'],
  ]) {
    const { job, getDrepSubhandles } = setup(network, flag);
    await expect(job.process()).resolves.toEqual({ skipped: 'switched-off' });
    expect(getDrepSubhandles).not.toHaveBeenCalled();
    job.onModuleDestroy();
  }
});

it('fails the run when Redis cannot be reached', async () => {
  const { job, getDrepSubhandles } = setup('mainnet', 'true', '1');
  await expect(job.process()).rejects.toThrow();
  expect(getDrepSubhandles).not.toHaveBeenCalled();
  job.onModuleDestroy();
});

describe.skipIf(!host || !port)('DRep Handle snapshots (Redis)', () => {
  let redis: Redis;
  const jobs: DrepHandles[] = [];
  function worker(network = 'mainnet') {
    const made = setup(network);
    jobs.push(made.job);
    return made;
  }
  const handle = (id: string, key = snapshot) =>
    redis.hget(key, canonicalDrepId(id));
  async function cleanup() {
    const preview = drepHandleSnapshotKey('preview');
    await redis.del(snapshot, lease, preview, `${preview}:refresh`);
  }
  beforeEach(async () => {
    redis = new Redis({
      host,
      port: Number(port),
      // The snapshots are in the cache database, not database 0.
      db: redisDb(new ConfigService(), 'cache'),
      maxRetriesPerRequest: 0,
    });
    await cleanup();
  });
  afterEach(async () => {
    for (const job of jobs.splice(0)) job.onModuleDestroy();
    await cleanup();
    redis.disconnect();
  });

  it('shares one daily refresh across pods and isolates networks', async () => {
    const a = worker();
    const b = worker();
    const preview = worker('preview');
    for (const current of [a, b])
      current.getDrepSubhandles.mockResolvedValue({
        kind: 'found',
        value: [row('alpha@drep', first)],
      });
    preview.getDrepSubhandles.mockResolvedValue({
      kind: 'found',
      value: [row('beta@drep', first)],
    });
    const runs = await Promise.all([a.job.process(), b.job.process()]);
    // The pod that does not hold the lease has nothing to do, which is a success.
    expect(runs).toHaveLength(2);
    expect(runs).toContainEqual({ refreshed: true, handles: 1 });
    expect(runs).toContainEqual({ refreshed: false });
    await expect(preview.job.process()).resolves.toMatchObject({
      refreshed: true,
    });
    await expect(a.job.process()).resolves.toEqual({ refreshed: false });
    expect(
      a.getDrepSubhandles.mock.calls.length +
        b.getDrepSubhandles.mock.calls.length,
    ).toBe(1);
    expect(await handle(first)).toBe('alpha@drep');
    expect(await handle(first, drepHandleSnapshotKey('preview'))).toBe(
      'beta@drep',
    );
    expect(await redis.hget(snapshot, 'checkedAt')).toMatch(/^\d{4}-.*Z$/);
    expect(await redis.pttl(snapshot)).toBeGreaterThan(2 * day - 10_000);
  });

  it('does not let a run that lost its lease overwrite a newer snapshot', async () => {
    const a = worker();
    const b = worker();
    type Feed = Awaited<ReturnType<HandleClient['getDrepSubhandles']>>;
    let resolveOld!: (result: Feed) => void;
    a.getDrepSubhandles.mockReturnValue(
      new Promise<Feed>((resolve) => {
        resolveOld = resolve;
      }),
    );
    b.getDrepSubhandles.mockResolvedValue({
      kind: 'found',
      value: [row('new@drep', first)],
    });
    const late = expect(a.job.process()).rejects.toThrow('lost its lease');
    await vi.waitFor(() => expect(a.getDrepSubhandles).toHaveBeenCalledOnce());
    await redis.del(lease);
    await b.job.process();
    resolveOld({ kind: 'found', value: [row('old@drep', first)] });
    await late;
    expect(await handle(first)).toBe('new@drep');
  });

  it('fails and keeps the previous snapshot when the list is unavailable, then replaces it', async () => {
    const { job, getDrepSubhandles } = worker();
    getDrepSubhandles
      .mockResolvedValueOnce({
        kind: 'found',
        value: [row('alpha@drep', first)],
      })
      .mockResolvedValueOnce({ kind: 'unavailable', reason: 'timeout' })
      .mockResolvedValueOnce({
        kind: 'found',
        value: [row('beta@drep', second)],
      });
    await job.process();
    await redis.pexpire(snapshot, day - 1000);
    await expect(job.process()).rejects.toThrow(
      'The DRep handle list could not be read (timeout)',
    );
    // The provider is left alone until the lease ends.
    await expect(job.process()).resolves.toEqual({ refreshed: false });
    expect(getDrepSubhandles).toHaveBeenCalledTimes(2);
    expect(await redis.pttl(lease)).toBeGreaterThan(590_000);
    expect(await handle(first)).toBe('alpha@drep');
    expect(await redis.pttl(snapshot)).toBeLessThan(day);
    await redis.del(lease);
    await job.process();
    expect(await handle(first)).toBeNull();
    expect(await handle(second)).toBe('beta@drep');
  });
});
