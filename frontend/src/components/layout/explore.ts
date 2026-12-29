import type { IconName } from '@/components/ui/icon.types';
import { accountDestinations } from './header.types';
import { mobileDestinations } from './mobile-menu.types';
import { NOTES_FOOTER_ENABLED } from './footer';

export const exploreDestinations = {
  ...mobileDestinations,
  register: '/dreps/register',
  notes: '/dreps/notes',
  votingCenter: accountDestinations.votingCenter,
  drepAnalytics: '/analytics/dreps',
  actionAnalytics: '/analytics/governance-actions',
  delegationAnalytics: '/analytics/delegation',
  votingBodies: '/analytics/voting-bodies',
  record: '/voting-center/record',
  myDonations: accountDestinations.myDonations,
  saved: '/saved',
  sitemap: '/sitemap',
} as const;

export type ExploreDestination = keyof typeof exploreDestinations;

/**
 * Full catalog keys, so the menu reuses the wording each page already has.
 * Only shell namespaces reach every page's client messages.
 */
export const exploreLabels = {
  home: 'shell.home',
  pulse: 'shell.pulse',
  dreps: 'system.goals.link.directory',
  aboutDreps: 'shell.aboutDreps',
  register: 'drepRegistration.title',
  notes: 'footer.notes',
  offChain: 'footer.offChain',
  onChain: 'footer.onChain',
  surveys: 'shell.surveys',
  votingCenter: 'walletMenu.votingCenter',
  analytics: 'shell.exploreMenu.treasuryAnalytics',
  drepAnalytics: 'shell.exploreMenu.drepAnalytics',
  actionAnalytics: 'shell.exploreMenu.actionAnalytics',
  delegationAnalytics: 'system.goals.link.delegation',
  votingBodies: 'shell.exploreMenu.votingBodies',
  mbos: 'shell.mbos',
  entities: 'shell.entities',
  cip1694: 'shell.cip1694',
  constitution: 'shell.constitution',
  record: 'votingCenter.record.title',
  myDonations: 'myDonations.title',
  saved: 'savedItems.title',
  sitemap: 'footer.sitemap',
} as const satisfies Record<ExploreDestination, string>;

export const exploreIcons = {
  home: 'house',
  pulse: 'activity',
  dreps: 'users',
  aboutDreps: 'info',
  register: 'user-plus',
  notes: 'notebook-pen',
  offChain: 'lightbulb',
  onChain: 'link',
  surveys: 'clipboard-list',
  votingCenter: 'vote',
  analytics: 'chart-column',
  drepAnalytics: 'chart-line',
  actionAnalytics: 'chart-pie',
  delegationAnalytics: 'share-2',
  votingBodies: 'landmark',
  mbos: 'network',
  entities: 'building',
  cip1694: 'book-open',
  constitution: 'scroll-text',
  record: 'history',
  myDonations: 'heart',
  saved: 'download',
  sitemap: 'map',
} as const satisfies Record<ExploreDestination, IconName>;

type ExploreGroup = {
  key: string;
  label: string;
  items: readonly ExploreDestination[];
};

export const exploreGroups = [
  {
    key: 'dreps',
    label: 'shell.dreps',
    items: [
      'dreps',
      'aboutDreps',
      'register',
      // Notes stays undiscoverable until the footer's own gate opens.
      ...(NOTES_FOOTER_ENABLED ? (['notes'] as const) : []),
    ],
  },
  {
    key: 'governance',
    label: 'shell.exploreMenu.governance',
    items: ['offChain', 'onChain', 'surveys', 'votingCenter'],
  },
  {
    key: 'analytics',
    label: 'shell.analytics',
    items: [
      'analytics',
      'drepAnalytics',
      'actionAnalytics',
      'delegationAnalytics',
      'votingBodies',
    ],
  },
  {
    key: 'records',
    label: 'shell.exploreMenu.records',
    items: ['mbos', 'entities', 'cip1694', 'constitution', 'sitemap'],
  },
] as const satisfies readonly ExploreGroup[];

export const exploreOwnPages = {
  key: 'yours',
  label: 'shell.exploreMenu.yours',
  items: ['home', 'record', 'myDonations', 'saved'],
} as const satisfies ExploreGroup;

/** The one destination a path belongs to: its longest matching parent. */
export function currentExploreDestination(
  pathname: string,
): ExploreDestination | undefined {
  if (pathname === '/') return 'home';
  const [match] = (
    Object.entries(exploreDestinations) as [ExploreDestination, string][]
  )
    .filter(
      ([key, href]) =>
        key !== 'home' &&
        (pathname === href || pathname.startsWith(`${href}/`)),
    )
    .sort(([, a], [, b]) => b.length - a.length);
  // Profiles live under /dreps/<id>, below About DReps, but are directory pages.
  if (match?.[0] === 'aboutDreps' && pathname !== match[1]) return 'dreps';
  return match?.[0];
}
