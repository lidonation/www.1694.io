import { bech32 } from 'bech32';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { redisDb } from '../common/redis-connection';
import { DrepHandleIndex } from './drep-handle-index';
import { HandleClient } from './handle-client';

const localPort = process.env.ADA_HANDLE_TEST_REDIS_PORT;
const host = localPort ? '127.0.0.1' : process.env.QUOTA_TEST_REDIS_HOST;
const port = localPort ?? process.env.QUOTA_TEST_REDIS_PORT;
const first = 'drep1yfz7u9gkttlw33lqzjpzaf3q4fsdyzkklt3q6zsu2zuew4q9mqedy';
const alias = 'drep1ghhp29j6lm5v0cq5sgh2vg92vrfq44h6ugxs58zshxt4gc9yyy4';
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
const snapshot = 'ada-handle:{mainnet}:drep-index:v1';
const lease = `${snapshot}:refresh`;
const day = 86_400_000;

function setup(network: string, enabled = 'true') {
  const getDrepSubhandles = vi.fn<HandleClient['getDrepSubhandles']>();
  const index = new DrepHandleIndex(
    new ConfigService({
      CARDANO_NETWORK: network,
      ADA_HANDLE_ENABLED: enabled,
      REDIS_HOST: host,
      REDIS_PORT: port,
      REDIS_PASSWORD: '',
    }),
    { getDrepSubhandles },
  );
  return { index, getDrepSubhandles };
}

it('does no work when disabled or on an unsupported network', async () => {
  for (const [network, flag] of [
    ['mainnet', 'false'],
    ['preprod', 'true'],
  ]) {
    const { index, getDrepSubhandles } = setup(network, flag);
    index.onModuleInit();
    await expect(index.lookup(first)).resolves.toEqual({
      kind: 'unavailable',
      reason: 'disabled',
    });
    await index.refresh();
    expect(getDrepSubhandles).not.toHaveBeenCalled();
    index.onModuleDestroy();
  }
});

describe.skipIf(!host || !port)('DRep Handle snapshots (Redis)', () => {
  let redis: Redis;
  const indexes: DrepHandleIndex[] = [];
  function worker(network = 'mainnet') {
    const setupWorker = setup(network);
    indexes.push(setupWorker.index);
    return setupWorker;
  }
  async function cleanup() {
    const preview = snapshot.replace('mainnet', 'preview');
    await redis.del(snapshot, lease, preview, `${preview}:refresh`);
  }
  beforeEach(async () => {
    redis = new Redis({
      host,
      port: Number(port),
      // The index keeps its snapshots in the cache database, not database 0.
      db: redisDb(new ConfigService(), 'cache'),
      maxRetriesPerRequest: 0,
    });
    await cleanup();
  });
  afterEach(async () => {
    for (const index of indexes.splice(0)) index.onModuleDestroy();
    await cleanup();
    redis.disconnect();
  });

  it('shares one daily refresh across workers and isolates networks', async () => {
    const a = worker();
    const b = worker();
    const preview = worker('preview');
    for (const current of [a, b]) {
      current.getDrepSubhandles.mockResolvedValue({
        kind: 'found',
        value: [row('alpha@drep', first)],
      });
    }
    preview.getDrepSubhandles.mockResolvedValue({
      kind: 'found',
      value: [row('beta@drep', first)],
    });
    await Promise.all([
      a.index.refresh(),
      b.index.refresh(),
      preview.index.refresh(),
    ]);
    await a.index.refresh();
    await b.index.refresh();
    expect(
      a.getDrepSubhandles.mock.calls.length +
        b.getDrepSubhandles.mock.calls.length,
    ).toBe(1);
    await expect(b.index.lookup(alias)).resolves.toMatchObject({
      kind: 'found',
      value: { handle: 'alpha@drep', kind: 'drep' },
    });
    await expect(preview.index.lookup(alias)).resolves.toMatchObject({
      kind: 'found',
      value: { handle: 'beta@drep' },
    });
    expect(await redis.pttl(snapshot)).toBeGreaterThan(2 * day - 10_000);
  });

  it('does not let a worker that lost its lease overwrite a newer snapshot', async () => {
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
    const refresh = a.index.refresh();
    await vi.waitFor(() => expect(a.getDrepSubhandles).toHaveBeenCalledOnce());
    await redis.del(lease);
    await b.index.refresh();
    resolveOld({ kind: 'found', value: [row('old@drep', first)] });
    await refresh;
    await expect(a.index.lookup(first)).resolves.toMatchObject({
      kind: 'found',
      value: { handle: 'new@drep' },
    });
  });

  it('keeps the previous complete snapshot on failure, then removes entries on success', async () => {
    const { index, getDrepSubhandles } = worker();
    getDrepSubhandles
      .mockResolvedValueOnce({
        kind: 'found',
        value: [row('alpha@drep', first)],
      })
      .mockResolvedValueOnce({ kind: 'unavailable', reason: 'timeout' })
      .mockResolvedValueOnce({
        kind: 'found',
        value: [row('beta@drep', second)],
      })
      .mockResolvedValueOnce({ kind: 'found', value: [] });
    await index.refresh();
    const original = await index.lookup(first);
    await redis.pexpire(snapshot, day - 1000);
    await index.refresh();
    await index.refresh();
    expect(getDrepSubhandles).toHaveBeenCalledTimes(2);
    expect(await redis.pttl(lease)).toBeGreaterThan(590_000);
    expect(await index.lookup(first)).toEqual(original);
    expect(await redis.pttl(snapshot)).toBeLessThan(day);
    await redis.del(lease);
    await index.refresh();
    expect(await index.lookup(first)).toEqual({ kind: 'not_found' });
    await expect(index.lookup(second)).resolves.toMatchObject({
      kind: 'found',
      value: { handle: 'beta@drep' },
    });
    await redis.pexpire(snapshot, day - 1000);
    await index.refresh();
    expect(await index.lookup(second)).toEqual({ kind: 'not_found' });
    await redis.pexpire(snapshot, 1);
    await vi.waitFor(async () => {
      await expect(index.lookup(second)).resolves.toEqual({
        kind: 'unavailable',
        reason: 'upstream',
      });
    });
  });
});
