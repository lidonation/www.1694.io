import { beforeEach, expect, test, vi } from 'vitest';
import { setDraftOwner, captureDraftKey } from '@/lib/accountDrafts';
const rows = vi.hoisted(() => new Map());
vi.mock('idb', () => ({
  openDB: async () => ({
    get: async (_table: string, id: string) => rows.get(id),
    transaction: () => ({
      done: Promise.resolve(),
      objectStore: () => ({
        put: async (row: { id: string }) => {
          rows.set(row.id, row);
        },
        get: async (id: string) => rows.get(id),
        delete: async (id: string) => {
          rows.delete(id);
        },
      }),
    }),
  }),
}));
import {
  setItemToIndexedDB,
  getItemFromIndexedDB,
  deleteItemFromIndexedDB,
} from '@/lib/indexedDb';
beforeEach(() => {
  rows.clear();
  setDraftOwner(null, 0);
});
test('profile metadata reads, writes and deletions stay in their captured account scope', async () => {
  setDraftOwner('stakeA', 0);
  const oldDraft = captureDraftKey();
  await setItemToIndexedDB(oldDraft('metadataJsonLd'), { body: 'A' });
  setDraftOwner('stakeB', 0);
  expect(await getItemFromIndexedDB('metadataJsonLd')).toBeUndefined();
  await setItemToIndexedDB('metadataJsonLd', { body: 'B' });
  await deleteItemFromIndexedDB(oldDraft('metadataJsonLd'));
  expect(await getItemFromIndexedDB('metadataJsonLd')).toEqual({ body: 'B' });
  await setItemToIndexedDB(oldDraft('metadataJsonLd'), { body: 'late A' });
  expect(await getItemFromIndexedDB('metadataJsonLd')).toEqual({ body: 'B' });
  setDraftOwner('stakeA', 0);
  expect(await getItemFromIndexedDB('metadataJsonLd')).toEqual({
    body: 'late A',
  });
  setDraftOwner(null, 0);
  expect(await getItemFromIndexedDB('metadataJsonLd')).toBeNull();
});
