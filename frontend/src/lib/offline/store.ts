import { openDB, type IDBPDatabase } from 'idb';
import type { Locale } from '@/constants/locales';

/**
 * What the service worker and every tab share (#897): the saved answers, the
 * number that a wipe raises, the last signed-in account, a sign-out the server
 * has not confirmed, and the items a person chose to keep (#898).
 * `push-worker.js` opens the same database, so its version stays.
 */
export const OFFLINE_DB = '1694-offline';
export const PAGE_CACHES = '1694-pages-';

export type SavedAnswer = {
  hash: string;
  key: readonly unknown[];
  data: unknown;
  savedAt: number;
  release: string;
};

/** A proposal or DRep that a person chose to keep (#898). */
export type SavedItem = {
  /** Its page, as the worker saves it. One item for each language. */
  url: string;
  kind: 'proposal' | 'drep';
  id: string;
  locale: Locale;
  title: string;
  /** Every address and answer it needs. */
  pages: string[];
  answers: string[];
  /** The list page in the same language, kept with it. */
  list: string;
  /** Files of other sites that could not be read, such as a rationale. */
  missing: boolean;
};

let connection: Promise<IDBPDatabase> | undefined;
function open() {
  connection ??= openDB(OFFLINE_DB, 1, {
    upgrade(db) {
      db.createObjectStore('state');
      db.createObjectStore('answers', { keyPath: 'hash' });
    },
    blocking(_current, _blocked, event) {
      (event.target as IDBDatabase).close();
      connection = undefined;
    },
    terminated() {
      connection = undefined;
    },
  }).catch((error) => {
    connection = undefined;
    throw error;
  });
  return connection;
}

export async function wipeNumber(): Promise<number> {
  return (await (await open()).get('state', 'wipe')) ?? 0;
}

export async function readAnswer(
  hash: string,
): Promise<SavedAnswer | undefined> {
  return (await open()).get('answers', hash);
}

/** Saves unless a wipe came after `wipe` was read. */
export async function saveAnswer(answer: SavedAnswer, wipe: number) {
  const tx = (await open()).transaction(['state', 'answers'], 'readwrite');
  if (((await tx.objectStore('state').get('wipe')) ?? 0) === wipe)
    await tx.objectStore('answers').put(answer);
  await tx.done;
}

export async function deleteAnswer(hash: string) {
  await (await open()).delete('answers', hash);
}

export async function savedItems(): Promise<SavedItem[]> {
  return (await (await open()).get('state', 'chosen')) ?? [];
}

/** Changes the list, unless a wipe came after `wipe` was read. */
export async function changeSavedItems(
  change: (items: SavedItem[]) => SavedItem[],
  wipe?: number,
) {
  const tx = (await open()).transaction('state', 'readwrite');
  if (wipe === undefined || ((await tx.store.get('wipe')) ?? 0) === wipe)
    await tx.store.put(change((await tx.store.get('chosen')) ?? []), 'chosen');
  await tx.done;
}

/**
 * Remembers outside the database that something was chosen. Browsers that run
 * out of space delete the database, but many leave this.
 */
const KEEPS = '1694.keeps-items';
export function setKeepsItems(keeps: boolean) {
  try {
    if (keeps) localStorage.setItem(KEEPS, '1');
    else localStorage.removeItem(KEEPS);
  } catch {
    // Storage is blocked: nothing was saved either.
  }
}
export function keepsItems() {
  try {
    return localStorage.getItem(KEEPS) !== null;
  } catch {
    return false;
  }
}

/** Deletes everything saved for reading, visited or chosen. Nobody signs out. */
export async function clearSaved() {
  const tx = (await open()).transaction(['state', 'answers'], 'readwrite');
  await Promise.all([
    tx.objectStore('state').delete('chosen'),
    tx.objectStore('answers').clear(),
  ]);
  await tx.done;
  setKeepsItems(false);
  await deleteSavedPages();
}

/** Deletes the answers `isExpired` names. */
export async function tidyAnswers(isExpired: (answer: SavedAnswer) => boolean) {
  const tx = (await open()).transaction('answers', 'readwrite');
  for (let at = await tx.store.openCursor(); at; at = await at.continue())
    if (isExpired(at.value)) await at.delete();
  await tx.done;
}

/**
 * Raises the wipe number and deletes the answers in one step. Saved pages carry
 * the number they were saved under, so none can be opened from here on, even
 * when deleting them fails or the tab closes.
 */
export async function wipeStored(): Promise<number> {
  const tx = (await open()).transaction(['state', 'answers'], 'readwrite');
  const state = tx.objectStore('state');
  const next = ((await state.get('wipe')) ?? 0) + 1;
  await Promise.all([
    state.put(next, 'wipe'),
    state.delete('account'),
    state.delete('chosen'),
    tx.objectStore('answers').clear(),
  ]);
  await tx.done;
  return next;
}

export async function deleteSavedPages() {
  if (typeof caches === 'undefined') return;
  const names = await caches.keys();
  await Promise.all(
    names
      .filter((name) => name.startsWith(PAGE_CACHES))
      .map((name) => caches.delete(name)),
  );
}

export async function savedAccount(): Promise<string | undefined> {
  return (await open()).get('state', 'account');
}
export async function setSavedAccount(account: string) {
  await (await open()).put('state', account, 'account');
}

export async function isSignOutPending(): Promise<boolean> {
  return Boolean(await (await open()).get('state', 'signOut'));
}
export async function setSignOutPending(pending: boolean) {
  const db = await open();
  if (pending) await db.put('state', Date.now(), 'signOut');
  else await db.delete('state', 'signOut');
}
