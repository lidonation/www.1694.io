import { useSyncExternalStore } from 'react';
import { isOlderThan, offlineAges } from './rules';

/**
 * What on this page came from the device (#897). The worker writes the saved
 * time of a page on the root element, so the first paint already knows it.
 */
type SavedPage = {
  path: string;
  at: number;
  kind: 'learn' | 'text' | 'figures';
  deadline?: number;
  stale?: boolean;
};
type SavedPart = {
  at: number;
  kind: 'text' | 'mixed' | 'live';
  stale: boolean;
  used: () => boolean;
};
export type SavedView = {
  /** The oldest part. */
  savedAt: number;
  /** Past the age at which text gets the stronger warning. */
  old: boolean;
  /** The figures are too old and are not shown. */
  hidden: boolean;
  /** Already behind when it was saved. */
  stale: boolean;
};

const listeners = new Set<() => void>();
const parts = new Map<string, SavedPart>();
let page: SavedPage | null | undefined;

function savedPage() {
  if (page !== undefined) return page;
  const { savedAt, savedKind, savedDeadline } =
    document.documentElement.dataset;
  page = savedAt
    ? {
        path: location.pathname,
        at: Number(savedAt),
        kind: savedKind as SavedPage['kind'],
        deadline: savedDeadline ? Number(savedDeadline) : undefined,
      }
    : null;
  return page;
}
const shownPage = () => {
  const saved = savedPage();
  return saved?.path === location.pathname ? saved : null;
};

/** The saved time of the page on screen, for the data that came inside it. */
export function savedPageTime(): number | undefined {
  return typeof document === 'undefined' ? undefined : shownPage()?.at;
}

export function savedView(now = Date.now()): SavedView | null {
  const shown = shownPage();
  const used = [...parts.values()].filter((part) => part.used());
  if (!shown && !used.length) return null;
  const figuresOld = (at: number) =>
    isOlderThan(at, offlineAges.live.hide, now);
  const pageAge = offlineAges[shown?.kind === 'learn' ? 'learn' : 'text'].warn;
  return {
    savedAt: Math.min(...(shown ? [shown.at] : []), ...used.map((p) => p.at)),
    old:
      Boolean(shown && isOlderThan(shown.at, pageAge, now)) ||
      used.some((part) => isOlderThan(part.at, offlineAges.text.warn, now)),
    hidden:
      (shown?.kind === 'figures' &&
        (figuresOld(shown.at) ||
          (shown.deadline !== undefined && shown.deadline <= now))) ||
      used.some((part) => part.kind !== 'text' && figuresOld(part.at)),
    stale: Boolean(shown?.stale) || used.some((part) => part.stale),
  };
}

export function savedViewChanged() {
  if (typeof document === 'undefined') return;
  // Follows the page: the attribute was written for the document that opened.
  document.documentElement.toggleAttribute(
    'data-saved-old',
    Boolean(savedView()?.hidden),
  );
  for (const listener of listeners) listener();
}

/** Says whether the saved page on screen was already behind when it was saved. */
export function savedPageShown(stale: boolean) {
  const shown = shownPage();
  if (!shown || shown.stale === stale) return;
  shown.stale = stale;
  savedViewChanged();
}
/** The page on screen was read from the network again. */
export function pageFresh() {
  if (!shownPage()) return;
  page = null;
  savedViewChanged();
}

export function partSaved(hash: string, part: SavedPart) {
  parts.set(hash, part);
  savedViewChanged();
}
export const isPartSaved = (hash: string) => parts.has(hash);
export function partFresh(hash: string) {
  if (parts.delete(hash)) savedViewChanged();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
// A string, so an unchanged view is the same value.
const snapshot = () => JSON.stringify(savedView());

/** Null unless something on the page came from the device. */
export function useSavedView(): SavedView | null {
  return JSON.parse(useSyncExternalStore(subscribe, snapshot, () => 'null'));
}

function subscribeActions(listener: () => void) {
  const stop = subscribe(listener);
  window.addEventListener('online', listener);
  window.addEventListener('offline', listener);
  return () => {
    stop();
    window.removeEventListener('online', listener);
    window.removeEventListener('offline', listener);
  };
}
/** Voting, signing and sending wait for a connection and for current data. */
export const useActionsBlocked = () =>
  useSyncExternalStore(
    subscribeActions,
    () => !navigator.onLine || savedView() !== null,
    () => false,
  );

/** For tests: forgets what was read from the document. */
export function resetSavedView() {
  page = undefined;
  parts.clear();
}
