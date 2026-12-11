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
