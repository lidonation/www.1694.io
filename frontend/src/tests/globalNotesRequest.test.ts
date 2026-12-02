import { afterEach, expect, test, vi } from 'vitest';
import { readGlobalNotesPage } from '@/services/requests/readGlobalNotesPage';
import { noteCard } from './fixtures/profileNotes';
const response = () => ({
  notes: [
    {
      ...noteCard(7),
      publishedAt: '2026-10-03T00:00:00.000Z',
      updatedAt: '2026-10-03T00:00:00.000Z',
      author: {
        drepId: 1,
        voterId: 'drep_ada',
        displayName: 'Ada',
        imageUrl: null,
      },
      viewerReactions: [],
    },
  ],
  total: 1,
  page: 1,
  pageSize: 10,
  totalPages: 1,
  nextCursor: null,
  hasMore: false,
  delegationCheckFailed: false,
  readerScope: 'a'.repeat(64),
});
afterEach(() => vi.unstubAllGlobals());
function supply(value: unknown) {
  const fetcher = vi
    .fn()
    .mockResolvedValue({ ok: true, json: async () => value });
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}
test('anonymous first-page fetch is cookie-free, uncached and bounded, with no identity input or statistics call', async () => {
  const fetcher = supply(response());
  expect(await readGlobalNotesPage('omit')).toEqual(response());
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher).toHaveBeenCalledWith(
    expect.stringMatching(/\/notes\/all\?page=1$/),
    expect.objectContaining({
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
    }),
  );
});
test('anonymous delivery rejects restricted content and personalized flags instead of leaking titles or totals', async () => {
  for (const sharing of ['delegators', 'myself']) {
    const data = response();
    data.notes[0].sharing = sharing as 'delegators';
    supply(data);
    await expect(readGlobalNotesPage('omit')).rejects.toThrow();
    expect(await readGlobalNotesPage('include')).toEqual(data);
  }
  const data = response();
  supply({ ...data, notes: [{ ...data.notes[0], viewerReactions: ['like'] }] });
  await expect(readGlobalNotesPage('omit')).rejects.toThrow();
});
test('missing canonical identity, impossible counts, wrong page and overfull results fail closed', async () => {
  const data = response();
  for (const value of [
    {
      ...data,
      notes: [
        {
          ...data.notes[0],
          author: { ...data.notes[0].author, voterId: null },
        },
      ],
    },
    { ...data, total: 0 },
    { ...data, page: 2 },
    { ...data, totalPages: 9 },
    { ...data, notes: Array.from({ length: 11 }, () => data.notes[0]) },
  ]) {
    supply(value);
    await expect(readGlobalNotesPage('omit')).rejects.toThrow();
  }
});
test('transport failures reject and cancellation is passed through', async () => {
  const fetcher = vi.fn().mockResolvedValue({ ok: false });
  vi.stubGlobal('fetch', fetcher);
  const controller = new AbortController();
  await expect(
    readGlobalNotesPage('include', controller.signal),
  ).rejects.toThrow();
  expect(fetcher.mock.calls[0][1].signal).toBe(controller.signal);
});

test('root catalogs reuse the scoped profile-card copy for every shared key', async () => {
  const [{ default: en }, { default: scoped }] = await Promise.all([
    import('../../messages/en.json'),
    import('../../messages/profile-notes.en.json'),
  ]);
  const shared = en.profileNotes as Record<string, string>;
  const source: Record<string, string> = scoped;
  for (const [key, value] of Object.entries(shared))
    expect(source[key], key).toBe(value);
});

test('later pages validate their own offset/cardinality and reject contradictory continuation metadata', async () => {
  const data = { ...response(), page: 2, total: 11, totalPages: 2 };
  const fetcher = supply(data);
  expect(await readGlobalNotesPage('omit', undefined, 2)).toEqual(data);
  expect(fetcher.mock.calls[0][0]).toMatch(/page=2$/);
  for (const bad of [
    { ...data, hasMore: true },
    { ...data, nextCursor: '7' },
    { ...data, readerScope: undefined },
    { ...data, notes: [] },
  ]) {
    supply(bad);
    await expect(readGlobalNotesPage('omit', undefined, 2)).rejects.toThrow();
  }
});
