import { afterEach, expect, test, vi } from 'vitest';
import {
  getProfileNotes,
  loadProfileNotes,
  readNotesPage,
} from '@/services/requests/getProfileNotes';
import { noteCard, notesPage } from './fixtures/profileNotes';

vi.mock('@/constants/urls', () => ({
  urls: { baseServerUrl: 'https://api.example.test/api/' },
}));

afterEach(() => vi.unstubAllGlobals());

test.each([undefined, ['2', '3'], '3.5', '-2', '0', '1e3'])(
  'opens the first page for an invalid or ambiguous query: %j',
  (value) => expect(readNotesPage(value)).toBe(1),
);

test('loads ten per cursor to restore a shared URL and stops at the end', async () => {
  const fetchPage = vi
    .fn()
    .mockResolvedValueOnce(notesPage(23, 10, '14'))
    .mockResolvedValueOnce(notesPage(13, 10, '4'))
    .mockResolvedValueOnce(notesPage(3, 3, null));
  const result = await loadProfileNotes(readNotesPage('99'), fetchPage);
  expect(result.notes.map((note) => note.id)).toEqual(
    Array.from({ length: 23 }, (_, i) => 23 - i),
  );
  expect(fetchPage.mock.calls).toEqual([[null], ['14'], ['4']]);
  expect(result.numbers?.total).toBe(23);
});

test('restarts instead of mixing pages when a session loses access', async () => {
  const fetchPage = vi
    .fn()
    .mockResolvedValueOnce({
      ...notesPage(25, 10, '16'),
      reader: 'delegator',
      notes: [{ ...noteCard(25), sharing: 'delegators' }],
    })
    .mockResolvedValueOnce(notesPage(0, 0, null))
    .mockResolvedValueOnce(notesPage(23, 10, '14'))
    .mockResolvedValueOnce(notesPage(13, 10, '4'));
  const result = await loadProfileNotes(2, fetchPage);
  expect(fetchPage.mock.calls).toEqual([[null], ['16'], [null], ['14']]);
  expect(result.notes.map((note) => note.id)).toEqual(
    Array.from({ length: 20 }, (_, i) => 23 - i),
  );
});

test('uses only a profile ID and cursor; sending the cookie is explicit', async () => {
  const fetch = vi.fn(async () => Response.json(notesPage(23, 10, '14')));
  vi.stubGlobal('fetch', fetch);
  const signal = new AbortController().signal;
  await getProfileNotes(17, null, 'omit', signal);
  await getProfileNotes(17, '14', 'include', signal);
  expect(fetch).toHaveBeenNthCalledWith(
    1,
    'https://api.example.test/api/notes/drep/17',
    expect.objectContaining({ credentials: 'omit', cache: 'no-store', signal }),
  );
  expect(fetch).toHaveBeenNthCalledWith(
    2,
    'https://api.example.test/api/notes/drep/17?cursor=14',
    expect.objectContaining({
      credentials: 'include',
      cache: 'no-store',
      redirect: 'error',
      headers: { Accept: 'application/json' },
      signal,
    }),
  );
});

test('refuses to serialize a personalized or inconsistent response as public HTML', async () => {
  const publicPage = notesPage(23, 10, '14');
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ ...publicPage, reader: 'owner' }))
    .mockResolvedValueOnce(
      Response.json({
        ...publicPage,
        notes: [{ ...noteCard(1), sharing: 'delegators' }],
      }),
    );
  vi.stubGlobal('fetch', fetch);
  const signal = new AbortController().signal;
  await expect(getProfileNotes(17, null, 'omit', signal)).rejects.toThrow();
  await expect(getProfileNotes(17, null, 'omit', signal)).rejects.toThrow();
});

test('owner sharing is explicit and never enters anonymous server reads', async () => {
  const fetch = vi.fn(async (_url: string, _options: RequestInit) =>
    Response.json(notesPage(0, 0, null, 0)),
  );
  vi.stubGlobal('fetch', fetch);
  const signal = new AbortController().signal;
  await getProfileNotes(7, null, 'include', signal, ['myself']);
  await getProfileNotes(7, null, 'include', signal, []);
  await getProfileNotes(7, null, 'omit', signal, ['myself']);
  expect(fetch.mock.calls.map((call) => call[0])).toEqual([
    'https://api.example.test/api/notes/drep/7?sharing=myself',
    'https://api.example.test/api/notes/drep/7?sharing=',
    'https://api.example.test/api/notes/drep/7',
  ]);
});
