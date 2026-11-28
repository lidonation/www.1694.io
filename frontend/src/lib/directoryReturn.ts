import { headerDestinations } from '@/components/layout/header.types';

const storageKey = '1694.directoryReturn';
const directory = headerDestinations.dreps;

function listAddress(value: string | null) {
  return value === directory || value?.startsWith(`${directory}?`)
    ? value
    : null;
}

/**
 * The directory address this tab left for a profile, with its search, filters,
 * sort and page; the plain directory when the profile was opened directly.
 * Session storage, so a new tab or a typed address starts clean.
 */
export function readDirectoryReturn(): string {
  try {
    return listAddress(sessionStorage.getItem(storageKey)) ?? directory;
  } catch {
    return directory;
  }
}

/** Records the list view being left. `search` is `location.search`. */
export function rememberDirectoryReturn(search: string) {
  const query = search.replace(/^\?/, '');
  try {
    sessionStorage.setItem(
      storageKey,
      query ? `${directory}?${query}` : directory,
    );
  } catch {
    // Storage can be blocked; the plain directory is the fallback.
  }
}
