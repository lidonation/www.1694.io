import { urls } from '@/constants/urls';
import {
  GLOBAL_NOTES_PAGE_SIZE,
  globalNotesResponse,
  positivePage,
  type GlobalNotesResponse,
  type ReadableGlobalNotes,
} from './globalNotes.contract';

export async function readGlobalNotesPage(
  credentials: 'omit' | 'include',
  signal?: AbortSignal,
  page = 1,
): Promise<ReadableGlobalNotes> {
  const response = await fetch(
    `${urls.baseServerUrl.replace(/\/$/, '')}/notes/all?page=${positivePage.parse(page)}`,
    {
      credentials,
      cache: 'no-store',
      redirect: 'error',
      headers: { Accept: 'application/json' },
      signal,
    },
  );
  if (!response.ok) throw new Error('Notes unavailable');
  const result = globalNotesResponse.parse(await response.json());
  const { notes } = result;
  if (
    !notes.every(hasCanonicalAuthor) ||
    result.page !== page ||
    result.totalPages !== Math.ceil(result.total / GLOBAL_NOTES_PAGE_SIZE) ||
    notes.length !==
      Math.min(
        GLOBAL_NOTES_PAGE_SIZE,
        Math.max(0, result.total - (page - 1) * GLOBAL_NOTES_PAGE_SIZE),
      ) ||
    result.hasMore !== page < result.totalPages ||
    (result.nextCursor !== null) !== result.hasMore ||
    new Set(notes.map(({ id }) => id)).size !== notes.length ||
    (credentials === 'omit' &&
      notes.some(
        (note) =>
          note.sharing !== 'everyone' || note.viewerReactions.length > 0,
      ))
  )
    throw new Error('Unexpected notes audience or summaries');
  return { ...result, notes };
}

function hasCanonicalAuthor(
  note: GlobalNotesResponse['notes'][number],
): note is ReadableGlobalNotes['notes'][number] {
  return !!note.author.voterId?.trim();
}
