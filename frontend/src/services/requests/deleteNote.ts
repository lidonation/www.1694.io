import { endSession, sessionGeneration } from '@/auth/sessionState';
import { urls } from '@/constants/urls';
import { isRecordId } from './getNoteDetail';

export async function deleteNote(noteId: number, generation: number | null) {
  if (
    !isRecordId(noteId) ||
    generation === null ||
    generation !== sessionGeneration()
  )
    throw new Error('Deletion session changed');
  const response = await fetch(
    `${urls.baseServerUrl.replace(/\/$/, '')}/notes/${noteId}`,
    {
      method: 'DELETE',
      credentials: 'include',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
      headers: { Accept: 'application/json' },
    },
  );
  if (response.status === 401) endSession(generation);
  if (response.status !== 204 || generation !== sessionGeneration())
    throw new Error('Note was not deleted');
}
