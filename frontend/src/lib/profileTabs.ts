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

/**
 * Where a link to a DRep goes from anywhere else on the site: the Timeline
 * tab. The bare profile address still shows the Profile tab, and the tab order
 * is unchanged.
 */
export function drepLinkPath(drepId: string): `/dreps/${string}` {
  return profileTabPath(drepId, 'timeline');
}

/** The tab an address shows. Anything that is not a tab segment is Profile. */
export function profileTabFromPath(pathname: string | null): ProfileTab {
  const last = pathname?.split('?')[0]?.split('/').filter(Boolean).pop();
  return (
    profileTabs.find((tab) => tab !== 'profile' && tab === last) ?? 'profile'
  );
}

// Routes that sit beside /dreps/[drepid] and are not DRep IDs.
export const drepSiblingRoutes = ['list', 'notes', 'register', 'workflow'];
