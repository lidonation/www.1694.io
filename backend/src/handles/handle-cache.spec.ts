import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HandleCache } from './handle-cache';

const local = process.env.ADA_HANDLE_TEST_REDIS_PORT;
const host = local ? '127.0.0.1' : process.env.QUOTA_TEST_REDIS_HOST;
const port = local ?? process.env.QUOTA_TEST_REDIS_PORT;
const hit = {
  kind: 'found',
  value: { handle: 'hopper', kind: 'handle' },
} as const;
const miss = { kind: 'not_found' } as const;
const outage = { kind: 'unavailable', reason: 'timeout' } as const;
// Our own queue was full: no provider call was made, so retry soon.
const busy = { kind: 'unavailable', reason: 'busy' } as const;
const workers: HandleCache[] = [];
function worker(network = 'preview') {
  const cache = new HandleCache(
    new ConfigService({
      CARDANO_NETWORK: network,
      ADA_HANDLE_ENABLED: 'true',
      REDIS_HOST: host,
      REDIS_PORT: port,
      REDIS_PASSWORD: '',
    }),
  );
  workers.push(cache);
  return cache;
}
afterEach(() => {
  vi.useRealTimers();
  for (const cache of workers.splice(0)) cache.onModuleDestroy();
});

it('does not load on an unsupported network', async () => {
  const load = vi.fn().mockResolvedValue(hit);
  expect(await worker('unknown').lookup('stake', load)).toEqual({
    kind: 'unavailable',
    reason: 'disabled',
  });
  expect(load).not.toHaveBeenCalled();
});

describe.skipIf(!host || !port)('Handle cache (Redis)', () => {
  it.each([
    [hit, 720],
    [miss, 1440],
    [outage, 10],
    [busy, 1],
  ] as const)('expires %j after %i minutes', async (answer, minutes) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const cache = worker(),
      id = randomUUID(),
      now = Date.now();
    const load = vi.fn().mockResolvedValueOnce(answer).mockResolvedValue(hit);
    const first = await cache.lookup(id, load);
    expect(first).toMatchObject(answer);
    const ttl = minutes * 60000;
    if (answer.kind !== 'unavailable')
      expect(first).toMatchObject({ checkedAt: now, expiresAt: now + ttl });
    vi.setSystemTime(now + ttl - 1);
    expect(await cache.lookup(id, load)).toEqual(first);
    expect(load).toHaveBeenCalledTimes(1);
    vi.setSystemTime(now + ttl);
    expect(await cache.lookup(id, load)).toMatchObject(hit);
    expect(load).toHaveBeenCalledTimes(2);
  });
  it('shares one load across workers but not networks', async () => {
    const id = randomUUID(),
      load = vi.fn().mockResolvedValue(hit);
    const a = worker(),
      b = worker();
    const answers = await Promise.all([
      a.lookup(id, load),
      b.lookup(id, load),
      a.lookup(id, load),
    ]);
    expect(answers).toEqual(Array(3).fill(answers[0]));
    expect(load).toHaveBeenCalledTimes(1);
    expect(
      await worker('mainnet').lookup(id, () => Promise.resolve(miss)),
    ).toMatchObject(miss);
  });
  it('drops the former holder on refresh and fails closed on exceptions', async () => {
    const cache = worker(),
      id = randomUUID();
    const original = () => Promise.resolve(hit);
    expect(await cache.lookup(id, original)).toMatchObject(hit);
    await cache.refresh(id, () => Promise.resolve(miss));
    expect(await cache.lookup(id, original)).toMatchObject(miss);
    await cache.refresh(id, () => Promise.reject(new Error('offline')));
    expect(await cache.lookup(id, original)).toMatchObject({
      kind: 'unavailable',
    });
  });
  it('retry reloads only a busy row, never a fresh answer or a provider failure', async () => {
    const cache = worker();
    const busyId = randomUUID(),
      failedId = randomUUID(),
      answeredId = randomUUID();
    await cache.lookup(busyId, () => Promise.resolve(busy));
    await cache.lookup(failedId, () => Promise.resolve(outage));
    await cache.lookup(answeredId, () => Promise.resolve(miss));
    const load = vi.fn().mockResolvedValue(hit);
    expect(await cache.retry(busyId, load)).toMatchObject(hit);
    expect(await cache.lookup(busyId, load)).toMatchObject(hit);
    expect(await cache.retry(failedId, load)).toMatchObject(outage);
    expect(await cache.retry(answeredId, load)).toMatchObject(miss);
    expect(load).toHaveBeenCalledTimes(1);
  });
  it('treats an unreadable row as absent instead of failing every lookup', async () => {
    const cache = worker(),
      id = randomUUID();
    const raw = new Redis({ host, port: Number(port), lazyConnect: true });
    await raw.set(`ada-handle:{preview}:lookup:${id}`, 'not-json', 'PX', 60000);
    raw.disconnect();
    const load = vi.fn().mockResolvedValue(hit);
    expect(await cache.lookup(id, load)).toMatchObject(hit);
    expect(load).toHaveBeenCalledTimes(1);
  });
  it('fences old reads and removes negative entries only for swapped credentials', async () => {
    const a = worker(),
      b = worker(),
      changed = randomUUID(),
      added = randomUUID(),
      same = randomUUID();
    let start: () => void, finish: (value: typeof miss) => void;
    const started = new Promise<void>((resolve) => {
      start = resolve;
    });
    const old = a.lookup(
      changed,
      () =>
        new Promise<typeof miss>((resolve) => {
          finish = resolve;
          start();
        }),
    );
    await started;
    const absent = () => Promise.resolve(miss);
    await a.lookup(added, absent);
    await a.lookup(same, absent);
    await b.invalidateDReps([changed, added]);
    const drep = {
      kind: 'found',
      value: { handle: 'new@drep', kind: 'drep' },
    } as const;
    const present = () => Promise.resolve(drep);
    for (const id of [changed, added])
      expect(await b.lookup(id, present)).toMatchObject(drep);
    finish(miss);
    expect(await old).toMatchObject({ kind: 'unavailable' });
    expect(await a.lookup(changed, absent)).toMatchObject(drep);
    expect(await a.lookup(same, present)).toMatchObject(miss);
  });
});
