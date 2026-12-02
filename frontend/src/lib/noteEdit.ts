import { accountDraftKey } from './accountDrafts';
import type { EditableNote } from '@/services/requests/getEditableNote';
import type { NoteComposerValues } from './noteComposer.types';

export function editValues(note: EditableNote): NoteComposerValues {
  return {
    postTitle: note.title,
    postText: note.content,
    postTag: note.tag,
    postVisibility: note.visibility,
    links: note.links,
    uploads: note.uploads,
  };
}
export function responseCount(comments: unknown[]): number {
  return comments.reduce<number>((total, entry) => {
    if (!entry || typeof entry !== 'object') return total;
    const replies = (entry as { comments?: unknown }).comments;
    return total + 1 + (Array.isArray(replies) ? responseCount(replies) : 0);
  }, 0);
}
const saveReceipts = new Map<string, boolean>();
export function keepNoteSaveReceipt(id: string) {
  const key = accountDraftKey(`saved-note:${id}`);
  if (!key) return;
  saveReceipts.set(key, true);
  try {
    sessionStorage.setItem(key, 'saved');
  } catch {
    /* Optional success receipt. */
  }
}
export function hasNoteSaveReceipt(id: string): boolean {
  const key = accountDraftKey(`saved-note:${id}`);
  if (!key) return false;
  if (saveReceipts.has(key)) return saveReceipts.get(key)!;
  try {
    return sessionStorage.getItem(key) === 'saved';
  } catch {
    return false;
  }
}
export function clearNoteSaveReceipt(id: string) {
  const key = accountDraftKey(`saved-note:${id}`);
  if (!key) return;
  saveReceipts.set(key, false);
  try {
    sessionStorage.removeItem(key);
  } catch {
    /* Optional success receipt. */
  }
}
