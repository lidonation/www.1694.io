import { ConfigService } from '@nestjs/config';
import { afterEach, expect, it, vi } from 'vitest';
import { HandleBackfill, MAX_ATTEMPTS } from './handle-backfill';
import type { HandleCache } from './handle-cache';

const busy = { kind: 'unavailable', reason: 'busy' } as const;
const miss = { kind: 'not_found' } as const;
const config = (enabled = 'true') =>
  new ConfigService({
    CARDANO_NETWORK: 'mainnet',
    ADA_HANDLE_ENABLED: enabled,
  });
let fill: HandleBackfill | undefined;
afterEach(() => {
  fill?.onModuleDestroy();
  fill = undefined;
});
const settled = () =>
  vi.waitFor(() => expect(fill?.size()).toBe(0), { timeout: 3000 });

it('works through busy addresses in the background until each is answered', async () => {
  const retry = vi
    .fn()
    .mockResolvedValueOnce(busy)
    .mockResolvedValueOnce(busy)
    .mockResolvedValue(miss);
  fill = new HandleBackfill(config(), { retry } as unknown as HandleCache, 1);
  const load = vi.fn();
  fill.schedule('stake1a', load);
  await settled();
  expect(retry).toHaveBeenCalledTimes(3);
  expect(retry).toHaveBeenLastCalledWith('stake1a', load);
});

it('runs the default two workers side by side and stops when the queue is empty', async () => {
  const retry = vi.fn().mockResolvedValue(miss);
  fill = new HandleBackfill(config(), { retry } as unknown as HandleCache);
  for (const id of ['stake1a', 'stake1b', 'stake1c'])
    fill.schedule(id, vi.fn());
  await settled();
  expect(retry).toHaveBeenCalledTimes(3);
  fill.schedule('stake1d', vi.fn());
  await settled();
  expect(retry).toHaveBeenCalledTimes(4);
});

it('asks once per address however often it is scheduled', async () => {
  let release: (value: typeof miss) => void = () => {};
  const retry = vi.fn(
    (_id: string) => new Promise<typeof miss>((done) => (release = done)),
  );

  fill = new HandleBackfill(config(), { retry } as unknown as HandleCache, 1);
  fill.schedule('stake1a', vi.fn());
  fill.schedule('stake1a', vi.fn());
  fill.schedule('stake1b', vi.fn());
  fill.schedule('stake1b', vi.fn());
  await vi.waitFor(() => expect(retry).toHaveBeenCalledTimes(1));
  release(miss);
  await vi.waitFor(() => expect(retry).toHaveBeenCalledTimes(2));
  release(miss);
  await settled();
  expect(retry.mock.calls.map(([id]) => id)).toEqual(['stake1a', 'stake1b']);
});

it('drops a provider failure instead of retrying it, leaving the ten minute backoff', async () => {
  const retry = vi
    .fn()
    .mockResolvedValue({ kind: 'unavailable', reason: 'timeout' });
  fill = new HandleBackfill(config(), { retry } as unknown as HandleCache, 1);
  fill.schedule('stake1a', vi.fn());
  await settled();
  expect(retry).toHaveBeenCalledTimes(1);
});

it('keeps a bounded queue and does nothing while switched off', () => {
  const retry = vi.fn(() => new Promise(() => {}));
  fill = new HandleBackfill(config(), { retry } as unknown as HandleCache, 1);
  for (let i = 0; i < 6000; i++) fill.schedule(`stake1${i}`, vi.fn());
  expect(fill.size()).toBeLessThanOrEqual(5000);
  fill.onModuleDestroy();

  const off = vi.fn();
  fill = new HandleBackfill(
    config('false'),
    { retry: off } as unknown as HandleCache,
    1,
  );
  fill.schedule('stake1a', vi.fn());
  expect(fill.size()).toBe(0);
  expect(off).not.toHaveBeenCalled();
});

it('gives up on an address that stays busy, so a full queue cannot pin a worker forever', async () => {
  vi.useFakeTimers();
  try {
    const retry = vi.fn().mockResolvedValue(busy);
    fill = new HandleBackfill(config(), { retry } as unknown as HandleCache, 1);
    fill.schedule('stake1a', vi.fn());
    await vi.advanceTimersByTimeAsync(MAX_ATTEMPTS * 300);
    expect(retry).toHaveBeenCalledTimes(MAX_ATTEMPTS);
    expect(fill.size()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});
