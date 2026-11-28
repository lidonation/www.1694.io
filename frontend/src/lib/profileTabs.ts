import { isVotingOptionView } from './drepDisplay';

export const profileTabs = [
  'profile',
  'timeline',
  'votes',
  'delegators',
  'notes',
] as const;

export type ProfileTab = (typeof profileTabs)[number];

// Nobody votes or writes for an automatic option, so it has no Votes or Notes.
const automaticOptionTabs: readonly ProfileTab[] = [
  'profile',
  'timeline',
  'delegators',
];

export function profileTabsFor(drepId: string): readonly ProfileTab[] {
  return isVotingOptionView(drepId) ? automaticOptionTabs : profileTabs;
}

/** Locale-free address of a profile tab; the Profile tab is the bare profile. */
export function profileTabPath(
  drepId: string,
  tab: ProfileTab = 'profile',
): `/dreps/${string}` {
  const profile = `/dreps/${encodeURIComponent(drepId)}` as const;
  return tab === 'profile' ? profile : `${profile}/${tab}`;
}

/** The tab an address shows. Anything that is not a tab segment is Profile. */
export function profileTabFromPath(pathname: string | null): ProfileTab {
  const last = pathname?.split('?')[0]?.split('/').filter(Boolean).pop();
  return (
    profileTabs.find((tab) => tab !== 'profile' && tab === last) ?? 'profile'
  );
}

// Routes that sit beside /dreps/[drepid] and are not DRep IDs.
export const drepSiblingRoutes = ['list', 'notes', 'workflow'];

/** The profile tab a localized pathname addresses, or null for any other route. */
export function profileRouteFromPath(
  pathname: string,
): { locale: string; id: string; tab: ProfileTab } | null {
  const [, locale, section, id, segment, ...rest] = pathname
    .replace(/\/$/, '')
    .split('/');
  if (!locale || section !== 'dreps' || !id || rest.length) return null;
  if (drepSiblingRoutes.includes(id)) return null;
  // The Profile tab has no segment of its own: /dreps/<id>/profile is no page.
  const tab =
    segment === undefined
      ? 'profile'
      : profileTabs.find((name) => name !== 'profile' && name === segment);
  if (!tab) return null;
  try {
    return { locale, id: decodeURIComponent(id), tab };
  } catch {
    return null;
  }
}
