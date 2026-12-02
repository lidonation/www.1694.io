import { z } from 'zod';
import {
  notesSharingQuery,
  type NotesSharing,
} from '@/lib/profileNotesSharing';
import { urls } from '@/constants/urls';

const count = z.int().nonnegative();
const reactions = z.object({
  like: count,
  thumbsup: count,
  thumbsdown: count,
  rocket: count,
});
const card = z.object({
  id: z.int().positive(),
  title: z.string(),
  excerpt: z.string(),
  createdAt: z.iso.datetime(),
  editedAt: z.iso.datetime().nullable(),
  sharing: z.enum(['everyone', 'delegators', 'myself']),
  tags: z.array(z.string()),
  fileCount: count,
  linkCount: count,
  reactions,
  responseCount: count,
});
export const profileNoteCardSchema = card;

const numbers = z.object({
  total: count,
  months: z
    .array(
      z.object({
        month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
        count,
      }),
    )
    .length(6),
  reactions,
  reactionCount: count,
  responseCount: count,
  notesWithResponses: count,
  averageResponses: z.number().nonnegative(),
  tags: z.array(z.object({ tag: z.string(), count })).max(4),
});
const page = z.object({
  notes: z.array(card).max(10),
  filteredTotal: count,
  total: count.optional(),
  sharingCounts: z
    .object({ everyone: count, delegators: count, myself: count })
    .nullable()
    .optional(),
  nextCursor: z
    .string()
    .regex(/^[1-9]\d{0,9}$/)
    .nullable(),
  reader: z.enum([
    'anonymous',
    'non-delegator',
    'delegator',
    'owner',
    'unchecked',
  ]),
  numbers: numbers.nullable().catch(null),
});

export type ProfileNoteCard = z.infer<typeof card>;
export type ProfileNotesPage = z.infer<typeof page>;
export type ProfileNotesList = ProfileNotesPage & { loadedPages: number };
type ReadPage = (cursor: string | null) => Promise<ProfileNotesPage>;

/**
 * Pages of ten the server renders into anonymous HTML for one request. Each
 * page is a separate API read, so a deep `?page=` stays bounded here; with
 * JavaScript the browser continues to the requested page.
 */
export const SERVER_NOTES_PAGES = 20;

export function readNotesPage(value: string | string[] | undefined) {
  return typeof value === 'string' && /^[1-9]\d*$/.test(value)
    ? Math.min(Number(value), Number.MAX_SAFE_INTEGER)
    : 1;
}

export async function getProfileNotes(
  profileId: number,
  cursor: string | null,
  credentials: 'omit' | 'include',
  signal: AbortSignal,
  sharing?: readonly NotesSharing[],
): Promise<ProfileNotesPage> {
  const params = new URLSearchParams(
    sharing && credentials === 'include' ? notesSharingQuery(sharing) : '',
  );
  if (cursor) params.set('cursor', cursor);
  const query = params.size ? `?${params}` : '';
  const response = await fetch(
    `${urls.baseServerUrl.replace(/\/$/, '')}/notes/drep/${profileId}${query}`,
    {
      cache: 'no-store',
      credentials,
      redirect: 'error',
      headers: { Accept: 'application/json' },
      signal,
    },
  );
  if (!response.ok) throw new Error('Notes unavailable');
  const result = page.parse(await response.json());
  if (
    (credentials === 'omit' && result.reader !== 'anonymous') ||
    result.notes.some(({ sharing }) => {
      if (sharing === 'everyone') return false;
      if (sharing === 'myself') return result.reader !== 'owner';
      return result.reader !== 'owner' && result.reader !== 'delegator';
    })
  )
    throw new Error('Unexpected notes audience');
  return result;
}

function matchesList(list: ProfileNotesList, next: ProfileNotesPage) {
  return (
    list.reader === next.reader &&
    list.filteredTotal === next.filteredTotal &&
    next.notes.length > 0 &&
    next.nextCursor !== list.nextCursor &&
    !next.notes.some(({ id }) => list.notes.some((note) => note.id === id))
  );
}

function appendPage(
  list: ProfileNotesList,
  next: ProfileNotesPage,
): ProfileNotesList {
  return {
    ...list,
    notes: [...list.notes, ...next.notes],
    nextCursor: next.nextCursor,
    loadedPages: list.loadedPages + 1,
  };
}

export async function loadProfileNotes(
  target: number,
  read: ReadPage,
): Promise<ProfileNotesList> {
  // A cursor can disappear, or the server can reclassify the reader mid-load.
  // Never return a list assembled across two audiences.
  for (let attempt = 0; attempt < 2; attempt++) {
    let list: ProfileNotesList = { ...(await read(null)), loadedPages: 1 };
    while (list.nextCursor && list.loadedPages < target) {
      const next = await read(list.nextCursor);
      if (!matchesList(list, next)) break;
      list = appendPage(list, next);
    }
    if (!list.nextCursor || list.loadedPages >= target) return list;
  }
  throw new Error('Notes changed during paging');
}

export async function loadOlderProfileNotes(
  list: ProfileNotesList,
  read: ReadPage,
) {
  if (!list.nextCursor) return list;
  const next = await read(list.nextCursor);
  return matchesList(list, next)
    ? appendPage(list, next)
    : loadProfileNotes(list.loadedPages + 1, read);
}
