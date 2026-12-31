import {
  PAGE_CACHES,
  changeSavedItems,
  clearSaved,
  deleteAnswer,
  keepsItems,
  readAnswer,
  savedItems,
  setKeepsItems,
  wipeNumber,
  type SavedItem,
} from './store';
import type { Locale } from '@/constants/locales';
import { profileTabPath } from '@/lib/profileTabs';
import { proposalPath } from '@/lib/proposalDetail';
import { isExpired } from './answers';
import { offlineAges } from './rules';
import { tidySavedPages } from './visit';

/** The proposals and DReps a person chose to read offline (#898). */
export type ItemTarget = Pick<SavedItem, 'kind' | 'id' | 'locale' | 'title'>;
/** `savedAt` is the time of its oldest part, or null when a part is gone. */
export type HeldItem = SavedItem & { savedAt: number | null };

/**
 * `failed`: a part could not be read. `full`: no space. `blocked`: the browser
 * stores nothing. `release`: the page is newer than the worker.
 */
export type SaveProblem = 'failed' | 'full' | 'blocked' | 'release';
/** Also what can go wrong with an item that was saved. */
export type ItemProblem = SaveProblem | 'removeFailed';
export class SaveError extends Error {
  constructor(readonly problem: SaveProblem) {
    super(problem);
  }
}

const listeners = new Set<() => void>();
export const savedItemsChanged = () => {
  for (const listener of listeners) listener();
};
export function onSavedItemsChange(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const addressOf = (locale: Locale, path: string) =>
  new URL(`/${locale}${path}`, location.origin).href;
export const itemUrl = ({ kind, id, locale }: Omit<ItemTarget, 'title'>) =>
  addressOf(locale, kind === 'drep' ? profileTabPath(id) : proposalPath(id));

/** Every store of saved pages, with the addresses in it. */
async function pageStores() {
  const names = (await caches.keys()).filter((name) =>
    name.startsWith(PAGE_CACHES),
  );
  return Promise.all(
    names.map(async (name) => {
      const cache = await caches.open(name);
      const kept = new Set((await cache.keys()).map(({ url }) => url));
      return { cache, kept };
    }),
  );
}

/** When the oldest part was saved, or null unless every part is still there. */
export async function savedSince(
  { pages, answers }: Pick<SavedItem, 'pages' | 'answers'>,
  reading = pageStores(),
): Promise<number | null> {
  const stores = await reading;
  const wipe = await wipeNumber();
  const times: number[] = [];
  for (const url of pages) {
    const store = stores.find(({ kept }) => kept.has(url));
    const response = await store?.cache.match(url);
    const copy = JSON.parse(response?.headers.get('X-1694-Copy') ?? 'null') as {
      at: number;
      wipe: number;
      files: string[];
    } | null;
    if (
      !copy ||
      copy.wipe !== wipe ||
      Date.now() - copy.at >= offlineAges.text.remove ||
      !copy.files.every((file) => store!.kept.has(file))
    )
      return null;
    times.push(copy.at);
  }
  for (const hash of answers) {
    const answer = await readAnswer(hash);
    if (!answer || isExpired(answer)) return null;
    times.push(answer.savedAt);
  }
  return Math.min(...times);
}

/** Deletes parts that no item on the list needs. */
export async function discard({
  pages,
  answers,
}: Pick<SavedItem, 'pages' | 'answers'>) {
  const others = await savedItems();
  const needed = new Set(
    others.flatMap((item) => [...item.pages, ...item.answers]),
  );
  await Promise.all(
    answers.filter((hash) => !needed.has(hash)).map(deleteAnswer),
  );
  for (const name of await caches.keys()) {
    if (!name.startsWith(PAGE_CACHES)) continue;
    const cache = await caches.open(name);
    await Promise.all(
      pages.filter((url) => !needed.has(url)).map((url) => cache.delete(url)),
    );
  }
  // The worker then deletes the files that nothing needs any more.
  tidySavedPages();
}

export function problemOf(error: unknown): SaveProblem {
  if (error instanceof SaveError) return error.problem;
  return (error as Error | undefined)?.name === 'QuotaExceededError'
    ? 'full'
    : 'failed';
}

export async function removeItem(url: string): Promise<void> {
  let removed: SavedItem | undefined;
  let left = 0;
  await changeSavedItems((items) => {
    removed = items.find((item) => item.url === url);
    const others = items.filter((item) => item !== removed);
    left = others.length;
    return others;
  });
  if (!left) setKeepsItems(false);
  if (removed) await discard(removed);
  savedItemsChanged();
}

/** Everything kept for reading offline, also pages that were only visited. */
export async function removeEverything(): Promise<void> {
  await clearSaved();
  savedItemsChanged();
}

export type SavedList = {
  items: HeldItem[];
  /** The browser stores nothing for this site. */
  blocked: boolean;
  /** Something was on the list, and the browser deleted it. */
  cleared: boolean;
};
/** The whole list, or only the items of the one proposal or DRep `id` names. */
export async function savedList(id?: string): Promise<SavedList> {
  try {
    const all = await savedItems();
    const stores = pageStores();
    // Awaited even when nothing is listed: it fails where storage is blocked.
    await stores;
    const items = await Promise.all(
      all
        .filter((item) => id === undefined || item.id === id)
        .map(async (item) => ({
          ...item,
          savedAt: await savedSince(item, stores),
        })),
    );
    return { items, blocked: false, cleared: !all.length && keepsItems() };
  } catch {
    return { items: [], blocked: true, cleared: false };
  }
}
