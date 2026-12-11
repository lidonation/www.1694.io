import { draftOwner } from './accountDrafts';
import { restoredNoteValues } from './noteComposer';
import {
  loadProfileDraft,
  retireProfileDraft,
  saveProfileDraft,
  type ProfileDraft,
} from './profileDraft';
import type { NoteDraft, NoteDraftScope } from './noteDraft.types';
import type { NoteComposerValues } from './noteComposer.types';

const storageScope = ({ noteId, ...scope }: NoteDraftScope) => ({
  ...scope,
  noteDraftId: noteId,
});
export const ownsNoteDraft = (scope: NoteDraftScope) => {
  const owner = draftOwner();
  return (
    owner?.stakeAddress === scope.stakeAddress &&
    owner.network === scope.network
  );
};
// An Edit draft keeps the version it started from, so saving it later cannot
// silently overwrite a newer published edit (the server rejects a stale version).
const noteDraft = (draft: ProfileDraft | null): NoteDraft | null => {
  if (!draft) return null;
  const baseVersion = draft.baseHash === null ? NaN : Number(draft.baseHash);
  return {
    values: restoredNoteValues(draft.values),
    savedAt: draft.savedAt,
    baseVersion: Number.isSafeInteger(baseVersion) ? baseVersion : null,
  };
};
export async function loadNoteDraft(
  scope: NoteDraftScope,
): Promise<NoteDraft | null> {
  return noteDraft(await loadProfileDraft(storageScope(scope)));
}
export async function saveNoteDraft(
  scope: NoteDraftScope,
  values: NoteComposerValues,
  baseVersion: number | null = null,
): Promise<NoteDraft | null> {
  if (!ownsNoteDraft(scope)) return null;
  return noteDraft(
    await saveProfileDraft(storageScope(scope), {
      values: restoredNoteValues(values),
      baseHash: baseVersion === null ? null : String(baseVersion),
    }),
  );
}
export async function clearNoteDraft(scope: NoteDraftScope) {
  if (!ownsNoteDraft(scope)) return false;
  return retireProfileDraft(storageScope(scope));
}
