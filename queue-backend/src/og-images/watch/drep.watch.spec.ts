import { bech32 } from 'bech32';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DREP_OG_THROTTLE_MS } from '../queue';
import {
  DIRECTORY_LIMIT_MS,
  PAGE_RETRY_MS,
  type DirectoryDRep,
} from '../types/drep';
import { backendDRepDirectory, drepWatch } from './drep.watch';
import { watchHarness } from './og-watch.fixture';

const credential = (seed: number) => Array.from({ length: 28 }, () => seed);
const cip105 = (seed: number) =>
  bech32.encode('drep', bech32.toWords(credential(seed)), 200);
const cip129 = (seed: number) =>
  bech32.encode('drep', bech32.toWords([0x22, ...credential(seed)]), 200);
const metadata = (hash: string) => ({
  url: 'https://example.org/drep.jsonld',
  hash: hash.repeat(64),
});
const row = (
  seed: number,
  overrides: Partial<DirectoryDRep> = {},
): DirectoryDRep => ({
  drepId: cip129(seed),
  retired: false,
  metadata: metadata('a'),
  ...overrides,
});

function setup(pages: DirectoryDRep[][]) {
  const world = { pages };
  const watch = drepWatch(async function* () {
    yield* world.pages;
  });
  const h = watchHarness();
  return { world, h, run: () => h.run(watch) };
}

describe('DRep watch', () => {
  it('queues a DRep whose metadata changed under its CIP-105 id, held a minute', async () => {
    const { world, h, run } = setup([[row(1)], [row(2)]]);
    await run();
    world.pages = [[row(1, { metadata: metadata('b') })], [row(2)]];
    await run();
    await run();
    expect(h.taken()).toEqual([`drep/${cip105(1)}`]);
    expect(h.delays.get('drep')).toBe(DREP_OG_THROTTLE_MS);
  });

  it('queues a retirement once, a new DRep, and removed metadata', async () => {
    const { world, h, run } = setup([[row(1), row(2)]]);
    await run();
    world.pages = [
      [row(1, { retired: true }), row(2, { metadata: null }), row(3)],
    ];
    await run();
    await run();
    expect(h.taken()).toEqual([1, 2, 3].map((seed) => `drep/${cip105(seed)}`));
  });

  it('keeps the last print of a DRep that slipped between two pages', async () => {
    const { world, h, run } = setup([[row(1), row(2)]]);
    await run();
    world.pages = [[row(1)]];
    await run();
    world.pages = [[row(1), row(2)]];
    await run();
    expect(h.taken()).toEqual([]);
    world.pages = [[row(1)]];
    await run();
    world.pages = [[row(1), row(2, { retired: true })]];
    await run();
    expect(h.taken()).toEqual([`drep/${cip105(2)}`]);
  });
});

describe('backend DRep directory', () => {
  afterEach(() => vi.useRealTimers());
  const respond = (status: number, body: unknown = {}) =>
    new Response(JSON.stringify(body), { status });
  const walk = async (fetcher: typeof fetch) => {
    const rows: DirectoryDRep[] = [];
    for await (const page of backendDRepDirectory(
      () => 'http://backend',
      fetcher,
    )())
      rows.push(...page);
    return rows;
  };

  it('reads retired DReps too, and tries a failed page again after the backend hold', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(respond(200, { data: [row(1)], totalPages: 2 }))
      .mockResolvedValueOnce(respond(503))
      .mockResolvedValueOnce(respond(200, { data: [row(2)], totalPages: 2 }));
    const rows = walk(fetcher);
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    await vi.advanceTimersByTimeAsync(PAGE_RETRY_MS);
    await expect(rows).resolves.toEqual([row(1), row(2)]);
    expect(fetcher.mock.calls.map(([url]) => url as string)).toEqual([
      'http://backend/dreps?includeRetired=true&perPage=100&page=1',
      'http://backend/dreps?includeRetired=true&perPage=100&page=2',
      'http://backend/dreps?includeRetired=true&perPage=100&page=2',
    ]);
  });

  it('fails when a page stays unreadable', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const fetcher = vi.fn(async () => respond(503));
    const rows = expect(walk(fetcher)).rejects.toThrow('503');
    await vi.advanceTimersByTimeAsync(PAGE_RETRY_MS * 10);
    await rows;
    expect(fetcher).toHaveBeenCalledTimes(4);
  });

  it('gives up on a walk that would hold back the other watchers', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const fetcher = vi.fn(async () => {
      vi.advanceTimersByTime(DIRECTORY_LIMIT_MS / 2 + 1);
      return respond(200, { data: [row(1)], totalPages: 9 });
    });
    await expect(walk(fetcher)).rejects.toThrow('took too long, at page 3');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
