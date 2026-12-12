import 'fake-indexeddb/auto';
import { saveNoteDraft, loadNoteDraft } from '@/lib/noteDraft';
import { emptyNote } from '@/lib/noteComposer.types';
import { afterEach, expect, test } from 'vitest';
import {
  captureEditDraftClear,
  clearNoteDeleteReceipt,
  keepNoteDeleteReceipt,
  readNoteDeleteReceipt,
  withoutDeletedNote,
} from '@/lib/noteDeletion';
import { accountDraftKey, setDraftOwner } from '@/lib/accountDrafts';
import { notesPage } from '../fixtures/profileNotes';
afterEach(() => {
  setDraftOwner(null, 0);
  sessionStorage.clear();
  localStorage.clear();
});
test('captured cleanup clears only the deleted legacy draft, even if the wallet changed', async () => {
  setDraftOwner('stake_a', 0);
  const key = accountDraftKey('form:note:7')!;
  const other = accountDraftKey('form:note:8')!;
  const clear = captureEditDraftClear('drep', 7);
  sessionStorage.setItem(key, 'old');
  localStorage.setItem(key, 'legacy');
  sessionStorage.setItem(other, 'keep');
  setDraftOwner('stake_b', 0);
  const b = accountDraftKey('form:note:7')!;
  sessionStorage.setItem(b, 'other wallet');
  await clear();
  expect(sessionStorage.getItem(key)).toBeNull();
  expect(localStorage.getItem(key)).toBeNull();
  expect(sessionStorage.getItem(other)).toBe('keep');
  expect(sessionStorage.getItem(b)).toBe('other wallet');
});
test('deletion receipt is confined to the same account, network and profile', () => {
  setDraftOwner('stake_a', 0);
  keepNoteDeleteReceipt('drep', { id: 7, title: 'Treasury' });
  expect(readNoteDeleteReceipt('drep')?.title).toBe('Treasury');
  expect(readNoteDeleteReceipt('different')).toBeNull();
  setDraftOwner('stake_a', 1);
  expect(readNoteDeleteReceipt('drep')).toBeNull();
  setDraftOwner('stake_b', 0);
  expect(readNoteDeleteReceipt('drep')).toBeNull();
});
test.each(['everyone', 'delegators', 'myself'] as const)(
  'removes %s note and reduces count/chips once',
  (sharing) => {
    const base = {
      ...notesPage(7, 2, null, 2),
      loadedPages: 1,
      total: 3,
      sharingCounts: { everyone: 1, delegators: 1, myself: 1 },
    };
    base.notes[0].sharing = sharing;
    const next = withoutDeletedNote(base, 7);
    expect(next.notes.map(({ id }) => id)).toEqual([6]);
    expect(next.total).toBe(2);
    expect(next.filteredTotal).toBe(1);
    expect(next.sharingCounts![sharing]).toBe(0);
    expect(next.numbers).toBeNull();
    expect(withoutDeletedNote(next, 7)).toBe(next);
  },
);
test('deletion removes just the scoped IndexedDB edit draft and preserves profile and other notes', async () => {
  setDraftOwner('stake_scope', 0);
  const scope = {
    stakeAddress: 'stake_scope',
    network: 0,
    drepId: 'drep_scope',
    noteId: '7',
  };
  await saveNoteDraft(scope, {
    ...emptyNote,
    postTitle: 'Draft of deleted note',
  });
  await saveNoteDraft(
    { ...scope, noteId: '8' },
    { ...emptyNote, postTitle: 'Keep other note' },
  );
  await captureEditDraftClear(scope.drepId, 7)();
  expect(await loadNoteDraft(scope)).toBeNull();
  expect(
    (await loadNoteDraft({ ...scope, noteId: '8' }))?.values.postTitle,
  ).toBe('Keep other note');
});
test('a shown deletion receipt is cleared for that account and profile only', () => {
  setDraftOwner('stake_a', 0);
  keepNoteDeleteReceipt('drep', { id: 7, title: 'Treasury' });
  keepNoteDeleteReceipt('other', { id: 8, title: 'Budget' });
  clearNoteDeleteReceipt('drep');
  expect(readNoteDeleteReceipt('drep')).toBeNull();
  expect(readNoteDeleteReceipt('other')?.title).toBe('Budget');
});
