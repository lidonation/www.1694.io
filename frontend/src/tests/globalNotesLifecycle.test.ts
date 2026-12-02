import { expect, test, vi } from 'vitest';
import { loadGlobalNotes } from '@/services/requests/loadGlobalNotes';
import type { ReadableGlobalNotes } from '@/services/requests/globalNotes.contract';
import { noteCard } from './fixtures/profileNotes';
function page(n: number, total = 23): ReadableGlobalNotes {
  return {
    notes: Array.from(
      { length: Math.min(10, Math.max(0, total - (n - 1) * 10)) },
      (_, i) => ({
        ...noteCard(total - (n - 1) * 10 - i),
        publishedAt: '2026-10-03T00:00:00.000Z',
        updatedAt: '2026-10-03T00:00:00.000Z',
        author: {
          drepId: 1,
          voterId: 'drep_ada',
          displayName: 'Ada',
          imageUrl: null,
        },
        viewerReactions: [],
      }),
    ),
    total,
    page: n,
    pageSize: 10,
    totalPages: Math.ceil(total / 10),
    hasMore: n < Math.ceil(total / 10),
    nextCursor: n < Math.ceil(total / 10) ? String(total - n * 10 + 1) : null,
    delegationCheckFailed: false,
    readerScope: 'a'.repeat(64),
  };
}
test('loads the requested prefix, stopping at the available end even for an excessive URL', async () => {
  const read = vi.fn(async (n: number) => page(n));
  expect((await loadGlobalNotes(2, read)).notes).toHaveLength(20);
  read.mockClear();
  const all = await loadGlobalNotes(Number.MAX_SAFE_INTEGER, read);
  expect(all.notes).toHaveLength(23);
  expect(all.loadedPages).toBe(3);
  expect(read.mock.calls.map(([n]) => n)).toEqual([1, 2, 3]);
});
test('never assembles duplicate IDs, changed counts or mixed authorization snapshots', async () => {
  for (const change of ['duplicate', 'count', 'delegation', 'scope']) {
    await expect(
      loadGlobalNotes(2, async (n) => {
        const result = page(n);
        if (n === 2) {
          if (change === 'duplicate') result.notes[0].id = 23;
          if (change === 'count') result.total = 30;
          if (change === 'scope') result.readerScope = 'b'.repeat(64);
          if (change === 'delegation') result.delegationCheckFailed = true;
        }
        return result;
      }),
    ).rejects.toThrow();
  }
});
test('a rejected page never returns a partial prefix', async () => {
  await expect(
    loadGlobalNotes(2, async (n) => {
      if (n === 2) throw Error('offline');
      return page(n);
    }),
  ).rejects.toThrow('offline');
});
