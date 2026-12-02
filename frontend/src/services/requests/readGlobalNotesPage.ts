import { urls } from '@/constants/urls';
import {
  globalNotesResponse,
  type GlobalNotesResponse,
} from './globalNotes.contract';

export async function readGlobalNotesPage(
  credentials: 'omit' | 'include',
  signal?: AbortSignal,
): Promise<GlobalNotesResponse> {
  const response = await fetch(
    `${urls.baseServerUrl.replace(/\/$/, '')}/notes/all?page=1`,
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
  if (
    result.page !== 1 ||
    result.totalPages !== Math.ceil(result.total / 10) ||
    result.notes.length !== Math.min(10, result.total) ||
    new Set(result.notes.map(({ id }) => id)).size !== result.notes.length ||
    result.notes.some(
      (note) =>
        !note.author.voterId?.trim() ||
        (credentials === 'omit' &&
          (note.sharing !== 'everyone' || note.viewerReactions.length > 0)),
    )
  )
    throw new Error('Unexpected notes audience or summaries');
  return result;
}
