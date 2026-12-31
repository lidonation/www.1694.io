import 'fake-indexeddb/auto';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { useTextDraft } from '@/hooks/useTextDraft';
import { accountDraftKey, setDraftOwner } from '@/lib/accountDrafts';
import { loadProfileDraft, saveProfileDraft } from '@/lib/profileDraft';
import {
  inDraftOrder,
  loadTextDraft,
  removeExpiredTextDrafts,
  TEXT_DRAFT_MAX_AGE,
} from '@/lib/textDraft';
import type { UploadReceipt } from '../../../../backend/src/attachment/upload-contract';

const picture: UploadReceipt = {
  id: 7,
  publicId: '11111111-1111-4111-8111-111111111111',
  url: '/attachments/files/11111111-1111-4111-8111-111111111111',
  name: 'chart.png',
  mediaType: 'image/png',
  sizeBytes: 10,
};
let count = 0;
let id = '';
const settle = () => act(() => inDraftOrder(async () => {}));
const kept = () => loadTextDraft({ stakeAddress: 'stakeA', network: 0, id });
/** A closed and reopened tab: nothing of the page is left but the device store. */
async function open(draftId = id) {
  const view = renderHook(() => useTextDraft(draftId));
  await settle();
  return view;
}
async function write(text: string) {
  const view = await open();
  act(() => view.result.current.setText(text));
  await settle();
  return view;
}
beforeEach(() => {
  id = `note-response:${++count}:root`;
  sessionStorage.clear();
  setDraftOwner('stakeA', 0);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

test('text and picture receipts return after the tab closes', async () => {
  const view = await write('Unsent');
  act(() => view.result.current.addUpload(picture));
  await settle();
  view.unmount();
  sessionStorage.clear();
  const { result } = await open();
  expect(result.current).toMatchObject({ text: 'Unsent', uploads: [picture] });
});

test('only the account and network that wrote a draft can open it, also after signing out', async () => {
  (await write('Mine')).unmount();
  for (const [stake, network] of [
    [null, 0],
    ['stakeB', 0],
    ['stakeA', 1],
  ] as const) {
    setDraftOwner(stake, network);
    const { result, unmount } = await open();
    expect(result.current.text).toBe('');
    unmount();
  }
  setDraftOwner('stakeA', 0);
  expect((await open()).result.current.text).toBe('Mine');
});

test('text typed after the account changed is not written into either account', async () => {
  const view = await write('Mine');
  setDraftOwner('stakeB', 0);
  act(() => view.result.current.setText('Too late'));
  await settle();
  expect((await open()).result.current.text).toBe('');
  setDraftOwner('stakeA', 0);
  expect((await open()).result.current.text).toBe('Mine');
});

test('a confirmed send removes the draft, even after signing out', async () => {
  const view = await write('Sent');
  view.unmount();
  setDraftOwner(null, 0);
  act(() => view.result.current.clear('Sent'));
  await settle();
  setDraftOwner('stakeA', 0);
  expect(await kept()).toBeNull();
});

test('sending in one tab keeps newer text saved by another', async () => {
  const first = await write('First tab');
  const second = await open();
  act(() => second.result.current.setText('Second tab'));
  await settle();
  act(() => first.result.current.clear('First tab'));
  await settle();
  expect(first.result.current.text).toBe('');
  expect((await kept())?.text).toBe('Second tab');
});

test('emptying the box deletes the draft', async () => {
  const view = await write('Never mind');
  act(() => view.result.current.setText(''));
  await settle();
  expect(await kept()).toBeNull();
});

test('text typed before the draft arrives is added to it, and neither is lost', async () => {
  (await write('Kept')).unmount();
  const view = renderHook(() => useTextDraft(id));
  act(() => view.result.current.setText('Typed'));
  await settle();
  expect(view.result.current.text).toBe('Kept\n\nTyped');
  // A send that started before the kept text appeared did not include it.
  act(() => view.result.current.clear('Typed'));
  await settle();
  expect((await kept())?.text).toBe('Kept\n\nTyped');
});

test('a draft is deleted 30 days after its last edit, whoever wrote it; notes stay', async () => {
  const note = {
    stakeAddress: 'stakeA',
    network: 0,
    drepId: 'drep',
    noteDraftId: 'new',
  };
  vi.useFakeTimers({ toFake: ['Date'], now: 1_900_000_000_000 });
  await saveProfileDraft(note, { values: { a: 1 }, baseHash: null });
  (await write('Old')).unmount();
  setDraftOwner('stakeB', 0);
  vi.setSystemTime(1_900_000_000_000 + TEXT_DRAFT_MAX_AGE);
  await removeExpiredTextDrafts();
  setDraftOwner('stakeA', 0);
  expect((await kept())?.text).toBe('Old');
  setDraftOwner('stakeB', 0);
  vi.setSystemTime(1_900_000_000_000 + TEXT_DRAFT_MAX_AGE + 1);
  await removeExpiredTextDrafts();
  // Back in time, so only a real deletion can make it disappear.
  vi.setSystemTime(1_900_000_000_000);
  setDraftOwner('stakeA', 0);
  expect(await kept()).toBeNull();
  expect(await loadProfileDraft(note)).not.toBeNull();
});

test.each(['full', 'disabled'])(
  'typing works when storage is %s',
  async (why) => {
    const fail = () => {
      throw new DOMException(why, 'QuotaExceededError');
    };
    if (why === 'full')
      vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(fail);
    else
      vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(fail);
    const view = await write('Still here');
    expect(view.result.current.text).toBe('Still here');
    act(() => view.result.current.clear('Still here'));
    await settle();
    expect(view.result.current.text).toBe('');
  },
);

test('a draft left in an open tab by the previous release moves over once', async () => {
  const key = accountDraftKey(id)!;
  sessionStorage.setItem(key, 'From before');
  sessionStorage.setItem(`${key}:pictures`, JSON.stringify([picture]));
  await waitFor(async () =>
    expect((await open()).result.current).toMatchObject({
      text: 'From before',
      uploads: [picture],
    }),
  );
  expect(sessionStorage).toHaveLength(0);
  expect((await kept())?.text).toBe('From before');
});
