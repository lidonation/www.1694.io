import { useSyncExternalStore } from 'react';
import { z } from 'zod';
import { usePreferences } from '@/hooks/usePreferences';
import { getPreferencesSnapshot } from '@/lib/preferences/store';

/** Models with a single-record page that the global search can return. */
export const visitKinds = [
  'drep',
  'action',
  'proposal',
  'survey',
  'entity',
  'mbo',
  'voter',
] as const;
export type VisitKind = (typeof visitKinds)[number];

const visit = z.object({
  kind: z.enum(visitKinds),
  href: z.string().startsWith('/'),
  title: z.string().min(1).max(300),
  visitedAt: z.number().int().nonnegative(),
});
export type RecentVisit = z.infer<typeof visit>;

export const RECENT_VISITS_KEY = '1694.recent-visits';
export const RECENT_VISITS_MAX = 8;
const EVENT = '1694:recent-visits';

const empty: RecentVisit[] = [];
let cachedRaw: string | null = null;
let cached: RecentVisit[] = empty;

export function readRecentVisits(): RecentVisit[] {
  if (typeof window === 'undefined') return empty;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(RECENT_VISITS_KEY);
  } catch {
    return empty;
  }
  if (raw === cachedRaw) return cached;
  cachedRaw = raw;
  try {
    const parsed = z.array(z.unknown()).parse(JSON.parse(raw ?? '[]'));
    // One bad entry drops itself, never the whole history.
    cached = parsed.flatMap((entry) => {
      const result = visit.safeParse(entry);
      return result.success ? [result.data] : [];
    });
  } catch {
    cached = empty;
  }
  return cached;
}

function write(visits: RecentVisit[]) {
  try {
    window.localStorage.setItem(RECENT_VISITS_KEY, JSON.stringify(visits));
  } catch {
    // Private mode or a full quota: history is a convenience, not a record.
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Records a visit, newest first, one entry per page, at most eight, unless Preferences turns it off. */
export function trackVisit(
  entry: Omit<RecentVisit, 'visitedAt'>,
  now = Date.now(),
) {
  if (getPreferencesSnapshot().preferences.recentVisits === 'off') return;
  const parsed = visit.safeParse({ ...entry, visitedAt: now });
  if (!parsed.success) return;
  const rest = readRecentVisits().filter((item) => item.href !== entry.href);
  write([parsed.data, ...rest].slice(0, RECENT_VISITS_MAX));
}

export function removeRecentVisit(href: string) {
  write(readRecentVisits().filter((item) => item.href !== href));
}

export function clearRecentVisits() {
  write([]);
}

function subscribe(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === RECENT_VISITS_KEY) onChange();
  };
  window.addEventListener(EVENT, onChange);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener('storage', onStorage);
  };
}

/** Every remembered page, even while Preferences keeps the list out of search. */
export function useStoredVisits() {
  return useSyncExternalStore(subscribe, readRecentVisits, () => empty);
}

export function useRecentVisits() {
  const { preferences } = usePreferences();
  const visits = useStoredVisits();
  return preferences.recentVisits === 'on' ? visits : empty;
}

const detailRoutes: { kind: VisitKind; pattern: RegExp }[] = [
  {
    kind: 'drep',
    pattern:
      /^\/dreps\/(?!list$|notes$|register$|workflow$)([^/]+)(?:\/(?:votes|timeline|delegators|notes))?\/?$/,
  },
  {
    kind: 'action',
    pattern: /^\/cardano-governance-actions\/([^/]+)(?:\/votes)?\/?$/,
  },
  { kind: 'proposal', pattern: /^\/cardano-governance-proposals\/([^/]+)\/?$/ },
  {
    kind: 'survey',
    pattern: /^\/cardano-governance-surveys\/([0-9a-f]{64}\/\d+)\/?$/,
  },
  {
    kind: 'entity',
    pattern: /^\/cardano-treasury-funded-entities\/([a-z0-9-]+)\/?$/,
  },
  { kind: 'mbo', pattern: /^\/cardano-mbos-groups\/([a-z0-9-]+)\/?$/ },
  { kind: 'voter', pattern: /^\/voters\/([^/]+)\/?$/ },
];

/** The record a locale-free pathname shows, with its canonical page. */
export function matchDetailRoute(pathname: string) {
  for (const { kind, pattern } of detailRoutes) {
    const match = pattern.exec(pathname);
    if (!match) continue;
    const base = pathname.split('/').slice(0, 2).join('/');
    return { kind, href: `${base}/${match[1]}` };
  }
  return null;
}

/**
 * The record's own name from a document title such as
 * "Intersect · MBOs & Groups · 1694.io" or "Alice – Profile | 1694.io".
 * A bare site title means the page has not named its record yet.
 */
export function titleFromDocument(title: string) {
  const head = title
    .split(/ \| | · /)[0]
    ?.replace(/ – [^–]+$/, '')
    .trim();
  if (!head || /^1694\.io$/i.test(head)) return null;
  return head;
}
