import { accountDraftKey } from './accountDrafts';
import type { NoteSharing } from './noteComposer.types';
const receipts = new Map<string, NoteSharing>();
const keyFor = (id: string) => accountDraftKey(`published-note:${id}`);
export function keepNotePublishReceipt(id: string, sharing: NoteSharing) {
  const key = keyFor(id);
  if (!key) return;
  receipts.set(key, sharing);
  try {
    sessionStorage.setItem(key, sharing);
  } catch {
    /* Memory covers client navigation when storage is disabled. */
  }
}
export function readNotePublishReceipt(id: string): NoteSharing | null {
  const key = keyFor(id);
  if (!key) return null;
  let value: string | null = receipts.get(key) ?? null;
  try {
    value ??= sessionStorage.getItem(key);
  } catch {
    /* Use the in-memory receipt. */
  }
  return value === 'everyone' || value === 'delegators' || value === 'myself'
    ? value
    : null;
}
