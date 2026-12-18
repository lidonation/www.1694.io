import { afterEach, describe, expect, it, vi } from 'vitest';
import { TimelineFiguresCache } from './timeline-figures-cache';

function deferred() {
  let resolve!: (value: string) => void;
  const promise = new Promise<string>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
afterEach(() => vi.useRealTimers());
describe('bounded public figures cache', () => {
  it('coalesces misses, preserves source timestamps and expires without caching a failure', async () => {
    vi.useFakeTimers();
    const cache = new TimelineFiguresCache<string>(100, 2);
    const pending = deferred();
    const load = vi.fn(() => pending.promise);
    const first = cache.get('mainnet:canonical:revision1', load);
    const second = cache.get('mainnet:canonical:revision1', load);
    expect(load).toHaveBeenCalledTimes(1);
    pending.resolve('source-time');
    expect(await first).toBe('source-time');
    expect(await second).toBe('source-time');
    await vi.advanceTimersByTimeAsync(99);
    expect(await cache.get('mainnet:canonical:revision1', load)).toBe(
      'source-time',
    );
    await vi.advanceTimersByTimeAsync(2);
    const failure = vi.fn().mockRejectedValue(new Error('database failed'));
    await expect(
      cache.get('mainnet:canonical:revision1', failure),
    ).rejects.toThrow('database failed');
    expect(
      await cache.get('mainnet:canonical:revision1', () =>
        Promise.resolve('recovered'),
      ),
    ).toBe('recovered');
  });
  it('separates networks/revisions and never rejects distinct pending work', async () => {
    const cache = new TimelineFiguresCache<string>(100, 2);
    const pending = deferred();
    const first = cache.get('mainnet:canonical:1', () => pending.promise);
    const second = cache.get('preview:canonical:1', () => pending.promise);
    const third = cache.get('mainnet:canonical:2', () =>
      Promise.resolve('rollback-revision'),
    );
    expect(await third).toBe('rollback-revision');
    pending.resolve('old');
    expect(await Promise.all([first, second])).toEqual(['old', 'old']);
    // Settled values stay within capacity; the oldest is evicted first.
    expect(cache.size).toBe(2);
    expect(
      await cache.get('mainnet:canonical:2', () => Promise.resolve('reload')),
    ).toBe('reload');
  });
  it('starts every distinct load without a concurrency limit', async () => {
    const cache = new TimelineFiguresCache<string>(100, 256);
    const pending = deferred();
    const load = vi.fn(() => pending.promise);
    const reads = Array.from({ length: 50 }, (_, n) =>
      cache.get(`key-${n}`, load),
    );
    expect(load).toHaveBeenCalledTimes(50);
    pending.resolve('done');
    expect(await Promise.all(reads)).toHaveLength(50);
  });
  it('shares one in-flight load per key', async () => {
    const cache = new TimelineFiguresCache<string>(100, 256);
    const pending = deferred();
    const load = vi.fn(() => pending.promise);
    const reads = [cache.get('a', load), cache.get('a', load)];
    expect(load).toHaveBeenCalledTimes(1);
    pending.resolve('done');
    expect(await Promise.all(reads)).toEqual(['done', 'done']);
  });
});
