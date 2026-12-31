import type { BreadcrumbItem } from '@/components/ui/navigation.types';
import { headerDestinations } from '@/components/layout/header.types';
import type { ProposalDetail } from '@/lib/proposalDetail';
import { entityDirectoryPath } from '@/lib/entityRoutes';
import { directoryListPath } from '@/lib/directoryReturn';
import { profileTabPath } from '@/lib/profileTabs';

/*
 * The trails of public pages. A page's visible breadcrumb and its schema.org
 * markup are both built from the items returned here, so they cannot differ.
 */
type Labels<Key extends string> = (key: Key) => string;

/** A page directly below Home. */
export function sectionTrail(home: string, title: string): BreadcrumbItem[] {
  return [{ label: home, href: headerDestinations.home }, { label: title }];
}

/** A page below Learn, which has no page of its own. */
export function learnTrail(
  home: string,
  learn: string,
  title: string,
): BreadcrumbItem[] {
  return [
    { label: home, href: headerDestinations.home },
    { label: learn },
    { label: title },
  ];
}

/** A page below Analytics that is not one of its tabs. */
export function analyticsTrail(
  home: string,
  analytics: string,
  title: string,
): BreadcrumbItem[] {
  return [
    { label: home, href: headerDestinations.home },
    { label: analytics, href: headerDestinations.analytics },
    { label: title },
  ];
}

export type ActionFrameLabels = {
  home: string;
  proposals: string;
  onChain: string;
  action: string;
  votes: string;
};

type ActionTrail = {
  labels: ActionFrameLabels;
  /** The title as published; null when there is none to show. */
  actionTitle?: string | null;
} & (
  | { kind: 'list' | 'action'; actionPath?: never }
  // The votes trail links back to its action, so the path is required.
  | { kind: 'votes'; actionPath: string }
);

export function actionTrail({
  kind,
  labels,
  actionTitle,
  actionPath,
}: ActionTrail): BreadcrumbItem[] {
  const root: BreadcrumbItem[] = [
    { label: labels.home, href: headerDestinations.home },
    { label: labels.proposals },
  ];
  if (kind === 'list') return [...root, { label: labels.onChain }];
  root.push(
    { label: labels.onChain, href: headerDestinations.onChain },
    {
      label: actionTitle || labels.action,
      ...(actionTitle ? { sourceLanguage: 'und' } : {}),
      ...(kind === 'votes' ? { href: actionPath } : {}),
    },
  );
  return kind === 'votes' ? [...root, { label: labels.votes }] : root;
}

export function proposalListTrail(
  t: Labels<'home' | 'proposals' | 'offChain'>,
): BreadcrumbItem[] {
  return [
    { label: t('home'), href: headerDestinations.home },
    { label: t('proposals') },
    { label: t('offChain') },
  ];
}

/** The list of the proposal's own group and cycle, or every proposal. */
export function proposalListHref(record: ProposalDetail['record']): string {
  if (!record) return headerDestinations.offChain;
  const query = new URLSearchParams({
    group: record.group.slug,
    cycle: record.cycle.slug,
  });
  return `${headerDestinations.offChain}?${query}`;
}

export function proposalTrail(
  t: Labels<'home' | 'proposals' | 'offchain'>,
  title: string,
  record?: ProposalDetail['record'],
): BreadcrumbItem[] {
  return [
    { label: t('home'), href: headerDestinations.home },
    { label: t('proposals') },
    { label: t('offchain'), href: headerDestinations.offChain },
    ...(record
      ? [{ label: record.group.name, href: proposalListHref(record) }]
      : []),
    { label: title },
  ];
}

/** Every tab of a profile shows the same trail, ending in the DRep's name. */
export function profileTrail(
  t: Labels<'home' | 'dreps'>,
  current: BreadcrumbItem,
  directory: Pick<BreadcrumbItem, 'href' | 'onClick'> = {
    href: directoryListPath,
  },
): BreadcrumbItem[] {
  return [
    { label: t('home'), href: headerDestinations.home },
    { label: t('dreps'), ...directory },
    current,
  ];
}

export function noteTrail(
  t: Labels<'home' | 'dreps' | 'notes'>,
  author: { id: string; name: string },
  current: BreadcrumbItem,
  allNotes: string = profileTabPath(author.id, 'notes'),
): BreadcrumbItem[] {
  return [
    { label: t('home'), href: headerDestinations.home },
    { label: t('dreps'), href: directoryListPath },
    { label: author.name, href: profileTabPath(author.id) },
    { label: t('notes'), href: allNotes },
    current,
  ];
}

/** An entity's own pages; without a name, only the directory is known. */
export function entityTrail(
  t: Labels<'home' | 'directory'>,
  name?: string,
): BreadcrumbItem[] {
  const home = { label: t('home'), href: headerDestinations.home };
  return name
    ? [
        home,
        { label: t('directory'), href: entityDirectoryPath },
        { label: name },
      ]
    : [home, { label: t('directory') }];
}
