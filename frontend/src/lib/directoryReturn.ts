// Where a person was in the DRep directory when they opened a profile, so
// that coming back returns them there (spec 05, section 9).
//
// The Back button reads the position from the list's own history entry. The
// profile's Back to DReps link and DReps breadcrumb read the list address from session storage. Neither is
// applied to a fresh visit: a new tab or a typed address starts clean.

import { headerDestinations } from '@/components/layout/header.types';

export const directoryListPath = headerDestinations.dreps;

const storageKey = '1694.directoryReturn';
const stateKey = '__1694DirectoryReturn';

export type DirectoryPosition = { drepId: string; scrollY: number };
type DirectoryReturn = DirectoryPosition & {
  /** The list's query string when it was left, '' or starting with '?'. */
  search: string;
  /** Set by a profile link back; the next list visit at `search` restores. */
  pending?: boolean;
};

let listShownInDocument = false;

function position(value: unknown): DirectoryPosition | null {
  const { drepId, scrollY } = (value ?? {}) as Partial<DirectoryPosition>;
  return typeof drepId === 'string' &&
    drepId &&
    typeof scrollY === 'number' &&
    Number.isFinite(scrollY)
    ? { drepId, scrollY }
    : null;
}

// Session storage throws when the browser blocks it; the list and the profile
// must work without it.
function read(): DirectoryReturn | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null');
    const kept = position(value);
    const search: unknown = value?.search;
    if (!kept || (search !== '' && !String(search).startsWith('?')))
      return null;
    return { ...kept, search: String(search), pending: value.pending === true };
  } catch {
    return null;
  }
}

function write(value: DirectoryReturn | null) {
  try {
    if (value) sessionStorage.setItem(storageKey, JSON.stringify(value));
    else sessionStorage.removeItem(storageKey);
  } catch {}
}

/** A click that opens the link in this tab, not a new tab or window. */
export const isPlainClick = (event: {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}) =>
  event.button === 0 &&
  !event.metaKey &&
  !event.ctrlKey &&
  !event.shiftKey &&
  !event.altKey;

/**
 * Props for a link on the list that opens a profile: the attribute the return
 * focuses, and the click that records the position when it stays in this tab.
 */
export const directoryProfileLink = (drepId: string) => ({
  'data-drep-link': drepId,
  onClick: (event: Parameters<typeof isPlainClick>[0]) => {
    if (isPlainClick(event)) rememberDirectoryPosition(drepId);
  },
});

/** Call on the list as a profile is opened in this tab. */
export function rememberDirectoryPosition(drepId: string) {
  const kept = { drepId, scrollY: window.scrollY };
  write({ ...kept, search: location.search });
  history.replaceState({ ...history.state, [stateKey]: kept }, '');
}

/** The list address for a profile's links back, without the locale. */
export function directoryReturnHref(drepId: string) {
  const kept = read();
  return kept?.drepId === drepId
    ? directoryListPath + kept.search
    : directoryListPath;
}

/** Call as a profile's link back to the list is followed in this tab. */
export function requestDirectoryReturn(drepId: string) {
  const kept = read();
  if (kept?.drepId === drepId) write({ ...kept, pending: true });
}

/**
 * Call once each time the list is shown. Returns the position to restore, or
 * null on a fresh visit, which also forgets the recorded list.
 */
export function takeDirectoryPosition(): DirectoryPosition | null {
  const firstInDocument = !listShownInDocument;
  listShownInDocument = true;
  const kept = read();
  if (kept?.pending) write({ ...kept, pending: false });

  const fromHistory = position(history.state?.[stateKey]);
  if (fromHistory) {
    // When the list itself loaded this document, only a Back or Forward load
    // is a return. A reload or a retyped address keeps the entry's state, but
    // the person did not come back from a profile: leave them where the
    // browser puts them. Reloading a profile and then pressing Back is still
    // a return.
    const [loaded] = performance.getEntriesByType('navigation') as {
      type?: string;
      name?: string;
    }[];
    const listLoadedDocument =
      firstInDocument && loaded?.name === location.href;
    return listLoadedDocument && loaded.type !== 'back_forward'
      ? null
      : fromHistory;
  }
  if (kept?.pending && kept.search === location.search)
    return { drepId: kept.drepId, scrollY: kept.scrollY };
  write(null);
  return null;
}
