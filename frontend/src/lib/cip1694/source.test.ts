// @vitest-environment node
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { loadCip as initialLoader } from './source';
const fixture = readFileSync(
  new URL('../../tests/fixtures/cip1694.md', import.meta.url),
  'utf8',
);
let directory: string;
let loadCip: typeof initialLoader;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'cip-test-'));
  vi.resetModules();
  ({ loadCip } = await import('./source'));
});
const later = (hours: number) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(Date.now() + hours * 3_600_000);
};
afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
  await rm(directory, { recursive: true, force: true });
});
const success = () =>
  vi
    .fn()
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          {
            sha: 'a'.repeat(40),
            commit: { committer: { date: '2026-11-01T12:00:00Z' } },
          },
        ]),
      ),
    )
    .mockResolvedValueOnce(new Response(fixture));
describe('CIP source', () => {
  it('fetches the exact commit and persists it for outages across loader instances', async () => {
    const fetch = success();
    vi.stubGlobal('fetch', fetch);
    const state = await loadCip(directory);
    expect(state.kind).toBe('ready');
    expect(fetch.mock.calls[1][0]).toContain(
      '/' + 'a'.repeat(40) + '/CIP-1694/README.md',
    );
    const offline = vi.fn().mockRejectedValue(new Error('offline'));
    vi.stubGlobal('fetch', offline);
    vi.resetModules();
    const { loadCip: coldLoader } = await import('./source');
    const fallback = await coldLoader(directory);
    expect(fallback).toMatchObject({ kind: 'ready', stale: false });
    expect(offline).not.toHaveBeenCalled();
    if (state.kind === 'ready' && fallback.kind === 'ready')
      expect(fallback.document).toEqual(state.document);
    later(2);
    await vi.waitFor(async () =>
      expect(await coldLoader(directory)).toMatchObject({
        kind: 'ready',
        stale: true,
      }),
    );
  });
  it('returns an error without a saved copy', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('unavailable', { status: 503 })),
    );
    expect(await loadCip(directory)).toEqual({ kind: 'error' });
  });
  it('shares the deadline between delayed commit metadata and a stalled document body', async () => {
    // Native AbortSignal timers aren't controlled by Vitest's fake clock.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const timeout = vi
      .spyOn(AbortSignal, 'timeout')
      .mockImplementation((ms) => {
        const controller = new AbortController();
        setTimeout(() => controller.abort(), ms);
        return controller.signal;
      });
    const upstream = success();
    const started = Promise.withResolvers<void>();
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementationOnce(async () => {
        started.resolve();
        await new Promise((resolve) => setTimeout(resolve, 2_000));
        return upstream();
      })
      .mockImplementationOnce(async (_url, options) => {
        const signal = options?.signal;
        return new Response(
          new ReadableStream({
            start(controller) {
              signal?.addEventListener(
                'abort',
                () => controller.error(signal.reason),
                {
                  once: true,
                },
              );
            },
          }),
        );
      });
    vi.stubGlobal('fetch', fetch);
    try {
      const cold = loadCip(directory);
      await started.promise;
      await vi.advanceTimersByTimeAsync(2_000);
      expect(fetch).toHaveBeenCalledTimes(2);
      expect(timeout.mock.calls).toEqual([[3_000]]);
      const signal = fetch.mock.calls[0][1]?.signal;
      expect(fetch.mock.calls[1][1]?.signal).toBe(signal);
      expect(signal?.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(signal?.aborted).toBe(true);
      expect(await cold).toEqual({ kind: 'error' });
      await expect(
        readFile(join(directory, 'last-good.json')),
      ).rejects.toMatchObject({
        code: 'ENOENT',
      });

      vi.stubGlobal('fetch', success());
      expect(await loadCip(directory)).toMatchObject({
        kind: 'ready',
        stale: false,
        document: { commit: 'a'.repeat(40) },
      });
    } finally {
      timeout.mockRestore();
    }
  });
  it('gives a background refresh of a due copy the longer deadline', async () => {
    vi.stubGlobal('fetch', success());
    await loadCip(directory);
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const fetch = success();
    vi.stubGlobal('fetch', fetch);
    try {
      later(2);
      expect(await loadCip(directory)).toMatchObject({
        kind: 'ready',
        stale: false,
      });
      await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
      expect(timeout.mock.calls).toEqual([[10_000]]);
    } finally {
      timeout.mockRestore();
    }
  });
  it('does not replace the saved document with malformed content', async () => {
    vi.stubGlobal('fetch', success());
    await loadCip(directory);
    later(2);
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify([
              {
                sha: 'b'.repeat(40),
                commit: { committer: { date: '2026-11-02T00:00:00Z' } },
              },
            ]),
          ),
        )
        .mockResolvedValueOnce(new Response('bad')),
    );
    expect(await loadCip(directory)).toMatchObject({ stale: false });
    await vi.waitFor(async () =>
      expect(await loadCip(directory)).toMatchObject({
        kind: 'ready',
        stale: true,
        document: { commit: 'a'.repeat(40) },
      }),
    );
  });
  it('serves a due copy without the saved-copy warning while refreshing succeeds', async () => {
    vi.stubGlobal('fetch', success());
    await loadCip(directory);
    const beforeRefresh = JSON.parse(
      await readFile(join(directory, 'last-good.json'), 'utf8'),
    ).fetchedAt;
    later(2);
    const fetch = success();
    vi.stubGlobal('fetch', fetch);
    expect(await loadCip(directory)).toMatchObject({ stale: false });
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    await vi.waitFor(async () => {
      const saved = JSON.parse(
        await readFile(join(directory, 'last-good.json'), 'utf8'),
      );
      expect(saved.fetchedAt).not.toBe(beforeRefresh);
    });
    expect(await loadCip(directory)).toMatchObject({ stale: false });
  });
  it('shares one upstream fetch between concurrent cold requests', async () => {
    const fetch = success();
    vi.stubGlobal('fetch', fetch);
    const states = await Promise.all([1, 2, 3].map(() => loadCip(directory)));
    expect(states.every((state) => state.kind === 'ready')).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
