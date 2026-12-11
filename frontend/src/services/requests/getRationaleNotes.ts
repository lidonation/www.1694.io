import axiosInstance from '../axiosInstance';
import { getSingleDRepViaVoterId } from './getSingleDrepViaVoterId';
import { profileLookupId } from '@/lib/profileRoute';
import { copyNoteText } from '@/lib/noteRationale';
import type {
  RationaleNoteSource,
  RationaleNotesPage,
} from '@/lib/noteRationale.types';

const profileIds = new Map<string, Promise<number>>();

function rationaleProfileId(drepId: string) {
  let id = profileIds.get(drepId);
  if (!id) {
    id = getSingleDRepViaVoterId(profileLookupId(drepId) ?? drepId).then(
      (profile) => {
        if (!profile.drep_id) throw new Error('Profile is not available');
        return profile.drep_id;
      },
    );
    id.catch(() => profileIds.delete(drepId));
    profileIds.set(drepId, id);
  }
  return id;
}

export async function getRationaleNotes(
  drepId: string,
  cursor?: string,
  signal?: AbortSignal,
): Promise<RationaleNotesPage> {
  const profileId = await rationaleProfileId(drepId);
  const { data } = await axiosInstance.get<RationaleNotesPage>(
    `/notes/drep/${profileId}`,
    { params: { ownerOnly: 'true', cursor }, signal },
  );
  return data;
}

export async function getRationaleNote(
  id: number,
  signal?: AbortSignal,
): Promise<RationaleNoteSource> {
  const { data } = await axiosInstance.get(`/notes/${id}/single`, {
    params: { ownerOnly: 'true' },
    signal,
  });
  if (
    data.id !== id ||
    typeof data.title !== 'string' ||
    typeof data.content !== 'string' ||
    !['everyone', 'delegators', 'myself'].includes(data.visibility)
  )
    throw new Error('Note is not available');
  return {
    id,
    title: data.title,
    sharing: data.visibility,
    ...copyNoteText(data.content),
  };
}
