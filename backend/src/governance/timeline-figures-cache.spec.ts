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
  it('separates networks/revisions and bounds pending work instead of evicting it', async () => {
    const cache = new TimelineFiguresCache<string>(100, 2);
    const pending = deferred();
    const first = cache.get('mainnet:canonical:1', () => pending.promise);
    const second = cache.get('preview:canonical:1', () => pending.promise);
    await expect(
      cache.get('mainnet:canonical:2', () => Promise.resolve('wrong')),
    ).rejects.toThrow('busy');
    pending.resolve('old');
    await Promise.all([first, second]);
    expect(
      await cache.get('mainnet:canonical:2', () =>
        Promise.resolve('rollback-revision'),
      ),
    ).toBe('rollback-revision');
    expect(cache.size).toBe(2);
  });
  it('bounds distinct in-flight computations independently of retained cache size', async () => {
    const cache = new TimelineFiguresCache<string>(100, 256, 1);
    const pending = deferred();
    const first = cache.get('a', () => pending.promise);
    await expect(
      cache.get('b', () => Promise.resolve('no work')),
    ).rejects.toThrow('busy');
    pending.resolve('done');
    await first;
    expect(await cache.get('b', () => Promise.resolve('next'))).toBe('next');
  });
});
