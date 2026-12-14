import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { setDraftOwner } from '@/lib/accountDrafts';
import { getItemFromIndexedDB, setItemToIndexedDB } from '@/lib/indexedDb';

test('another tab can delete metadata storage and subsequent writes reopen it', async () => {
  setDraftOwner('stake-fixture', 0);
  await setItemToIndexedDB('draft', { text: 'Before deletion' });
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase('metadata');
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
  await setItemToIndexedDB('draft', { text: 'After deletion' });
  expect(await getItemFromIndexedDB('draft')).toEqual({
    text: 'After deletion',
  });
});
