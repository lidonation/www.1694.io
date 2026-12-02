import { clearNoteDraft } from './noteDraft';
import { accountDraftKey, captureDraftKey, draftOwner } from './accountDrafts';
import type { DeletedNote } from '@/services/requests/deleteNote.contract';
import type { ProfileNotesList } from '@/services/requests/getProfileNotes';

const receipts = new Map<string, DeletedNote>();
const receiptKey = (drepId: string) =>
  accountDraftKey(`deleted-note:${drepId}`);
export function keepNoteDeleteReceipt(drepId: string, note: DeletedNote) {
  const key = receiptKey(drepId);
  if (!key) return;
  receipts.set(key, note);
}
export function readNoteDeleteReceipt(drepId: string) {
  const key = receiptKey(drepId);
  return key ? (receipts.get(key) ?? null) : null;
}
/** A receipt is announced once; later visits to Notes show no banner. */
export function clearNoteDeleteReceipt(drepId: string) {
  const key = receiptKey(drepId);
  if (key) receipts.delete(key);
}

export function captureEditDraftClear(drepId: string, noteId: number) {
  const key = captureDraftKey()(`form:note:${noteId}`);
  const owner = draftOwner();
  const scope = owner && { ...owner, drepId, noteId: String(noteId) };
  return async () => {
    if (key)
      for (const storage of ['sessionStorage', 'localStorage'] as const) {
        try {
          window[storage].removeItem(key);
        } catch {
          /* Storage refusal cannot undo a deletion. */
        }
      }
    return scope ? clearNoteDraft(scope) : true;
  };
}

export function withoutDeletedNote(
  list: ProfileNotesList,
  noteId: number,
): ProfileNotesList {
  const note = list.notes.find(({ id }) => id === noteId);
  if (!note) return list;
  return {
    ...list,
    notes: list.notes.filter(({ id }) => id !== noteId),
    total: list.total === undefined ? undefined : Math.max(0, list.total - 1),
    filteredTotal: Math.max(0, list.filteredTotal - 1),
    sharingCounts: list.sharingCounts && {
      ...list.sharingCounts,
      [note.sharing]: Math.max(0, list.sharingCounts[note.sharing] - 1),
    },
    // The full aggregate (including off-page tags) is refreshed from the server.
    numbers: null,
  };
}
