import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import { setDraftOwner } from '@/lib/accountDrafts';
import { loadProfileDraft, saveProfileDraft } from '@/lib/profileDraft';
import { loadNoteDraft, saveNoteDraft, clearNoteDraft } from '@/lib/noteDraft';
import { emptyNote } from '@/lib/noteComposer.types';
let id = 0;
const scope = () => ({
  stakeAddress: 'stakeA',
  network: 0,
  drepId: `drep${++id}`,
  noteId: 'new',
});
beforeEach(() => setDraftOwner('stakeA', 0));
test('allowlists all note fields and isolates profile, DRep, note, network and account', async () => {
  const key = scope();
  const values = {
    ...emptyNote,
    postTitle: 'Draft title',
    postText: 'Unpublished text',
    postVisibility: 'myself' as const,
    postTag: ['governance'],
    links: [{ text: 'Source', url: 'https://example.org' }],
    token: 'secret',
    signature: 'secret',
  };
  await saveProfileDraft(key, { values: { givenName: 'Ada' }, baseHash: null });
  expect(await saveNoteDraft(key, values)).toBeTruthy();
  const stored = await loadNoteDraft(key);
  expect(stored?.values).toEqual({
    ...emptyNote,
    postTitle: values.postTitle,
    postText: values.postText,
    postVisibility: 'myself',
    postTag: values.postTag,
    links: values.links,
  });
  expect(stored?.savedAt).toBeGreaterThan(0);
  expect((await loadProfileDraft(key))?.values).toEqual({ givenName: 'Ada' });
  for (const other of [
    { ...key, noteId: '7' },
    { ...key, drepId: 'other' },
    { ...key, network: 1 },
    { ...key, stakeAddress: 'stakeB' },
  ])
    expect(await loadNoteDraft(other)).toBeNull();
  await clearNoteDraft(key);
  expect(await loadNoteDraft(key)).toBeNull();
  expect((await loadProfileDraft(key))?.values).toEqual({ givenName: 'Ada' });
});
test('account changes stop writes and old work returns only to the same owner', async () => {
  const key = scope();
  await saveNoteDraft(key, { ...emptyNote, postText: 'Original text' });
  setDraftOwner('stakeB', 0);
  expect(
    await saveNoteDraft(key, { ...emptyNote, postText: 'Wrong account' }),
  ).toBeNull();
  expect(await loadNoteDraft(key)).toBeNull();
  setDraftOwner('stakeA', 0);
  expect((await loadNoteDraft(key))?.values.postText).toBe('Original text');
});
test('denied or full IndexedDB fails safely without storing a partial draft', async () => {
  const { vi } = await import('vitest');
  const key = scope();
  const put = vi
    .spyOn(IDBObjectStore.prototype, 'put')
    .mockImplementation(() => {
      throw new DOMException('Full', 'QuotaExceededError');
    });
  expect(
    await saveNoteDraft(key, { ...emptyNote, postText: 'Still on this page' }),
  ).toBeNull();
  put.mockRestore();
  expect(await loadNoteDraft(key)).toBeNull();
});
