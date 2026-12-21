import { bech32 } from 'bech32';
import { describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import type { PinnedPageQuery } from 'src/governance/pinned-drep-directory';
import {
  DREP_OG,
  DRepOgWatch,
  drepOgId,
  observeDRepDirectory,
  planDRepOgRenders,
  type DirectoryPageReader,
} from './drep-og.watch';
import type { OgRenderEnqueuer } from './og-render.enqueuer';
import { DREP_OG_THROTTLE_MS, OG_TYPE_NAMES } from './queue';

const credential = (seed: number) => Array.from({ length: 28 }, () => seed);
const cip105 = (seed: number) =>
  bech32.encode('drep', bech32.toWords(credential(seed)), 200);
const cip129 = (seed: number) =>
  bech32.encode('drep', bech32.toWords([0x22, ...credential(seed)]), 200);
const metadata = (hash: string) => ({
  url: 'https://example.org/drep.jsonld',
  hash: hash.repeat(64),
  json_metadata: null,
});
type Row =
  Awaited<ReturnType<DirectoryPageReader>> extends infer P
    ? P extends { rows: (infer R)[] }
      ? R
      : never
    : never;

function setup(rows: Row[][]) {
  const state = { pages: rows };
  const read = vi.fn(async (query: PinnedPageQuery) => ({
    snapshot: 'snap-1',
    rows: state.pages[query.page - 1] ?? [],
    pagination: { totalPages: state.pages.length },
  }));
  const enqueuer = { changed: vi.fn(async () => true) };
  const watch = new DRepOgWatch(
    {} as BlockfrostService,
    enqueuer as unknown as OgRenderEnqueuer,
  );
  watch.readPage = read;
  return { state, read, enqueuer, watch };
}
const row = (seed: number, overrides: Partial<Row> = {}): Row => ({
  drep_id: cip129(seed),
  retired: false,
  metadata: metadata('a'),
  ...overrides,
});

describe('DRep OG watch', () => {
  it('records the first view, then queues a DRep whose metadata changed, held a minute', async () => {
    const { state, enqueuer, watch } = setup([[row(1), row(2)]]);
    expect(await watch.tick()).toEqual([]);
    state.pages = [[row(1, { metadata: metadata('b') }), row(2)]];
    expect(await watch.tick()).toEqual([cip105(1)]);
    expect(enqueuer.changed).toHaveBeenCalledWith(
      DREP_OG,
      cip105(1),
      DREP_OG_THROTTLE_MS,
    );
    expect(await watch.tick()).toEqual([]);
  });

  it('queues a retirement once, a new DRep, and removed metadata', async () => {
    const { state, watch } = setup([[row(1), row(2)]]);
    await watch.tick();
    state.pages = [
      [row(1, { retired: true }), row(2, { metadata: null }), row(3)],
    ];
    expect(await watch.tick()).toEqual([cip105(1), cip105(2), cip105(3)]);
    // Retired and still listed: its frozen image is not queued again.
    expect(await watch.tick()).toEqual([]);
  });

  it('walks every page at the first page snapshot', async () => {
    const { read, watch } = setup([[row(1)], [row(2)]]);
    await watch.tick();
    expect(read.mock.calls.map(([query]) => query)).toEqual([
      expect.objectContaining({
        page: 1,
        limit: 100,
        registration: 'registered_or_retired',
        snapshot: undefined,
      }),
      expect.objectContaining({ page: 2, snapshot: 'snap-1' }),
    ]);
  });

  it('keeps the last view when the directory fails or is not configured', async () => {
    const { state, read, enqueuer, watch } = setup([[row(1)]]);
    await watch.tick();
    read.mockRejectedValueOnce(new Error('503'));
    expect(await watch.tick()).toEqual([]);
    read.mockResolvedValueOnce(null);
    expect(await watch.tick()).toEqual([]);
    state.pages = [[row(1, { metadata: metadata('c') })]];
    expect(await watch.tick()).toEqual([cip105(1)]);
    expect(enqueuer.changed).toHaveBeenCalledTimes(1);
  });

  it('plans nothing on the first run and keys DReps by their CIP-105 id', async () => {
    expect(planDRepOgRenders(null, new Map([['a', '1']])).changed).toEqual([]);
    expect(drepOgId(cip129(4))).toBe(cip105(4));
    expect(drepOgId(cip105(4))).toBe(cip105(4));
    expect(await observeDRepDirectory(async () => null)).toBeNull();
  });

  it('uses a type the worker registers', () => {
    expect(OG_TYPE_NAMES).toContain(DREP_OG);
  });
});
