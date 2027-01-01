import {
  accountDestinations as account,
  headerDestinations as routes,
} from '@/components/layout/header.types';
import {
  footerExternalUrls,
  NOTES_FOOTER_ENABLED,
  translationSiteUrl,
} from '@/components/layout/footer';
import { analyticsHref, earlyTreasuryPath } from '@/lib/analyticsAddress';
import { entityDirectoryPath } from '@/lib/entityRoutes';
import { actionTypesPath } from '@/lib/governanceActionTypes';
import { mboDirectoryPath } from '@/lib/mboRoutes';

export type SitemapLink = {
  key: string;
  href: string;
  /** Proper names are not translated, as in the footer. */
  name?: string;
  wallet?: boolean;
  children?: readonly { key: string; href: string }[];
};

export type SitemapGroup = { key: string; links: readonly SitemapLink[] };

type External = Record<keyof typeof footerExternalUrls, string> & {
  govtool: string;
  support?: string;
};

export function sitemapGroups(external: External): readonly SitemapGroup[] {
  const groups: SitemapGroup[] = [
    {
      key: 'dreps',
      links: [
        { key: 'directory', href: routes.dreps },
        { key: 'aboutDreps', href: routes.aboutDreps },
        ...(NOTES_FOOTER_ENABLED
          ? [{ key: 'notes', href: '/dreps/notes' }]
          : []),
        { key: 'register', href: '/dreps/register', wallet: true },
      ],
    },
    {
      key: 'governance',
      links: [
        { key: 'onChain', href: routes.onChain },
        { key: 'offChain', href: routes.offChain },
        { key: 'surveys', href: routes.surveys },
        { key: 'pulse', href: routes.pulse },
      ],
    },
    {
      key: 'analytics',
      links: [
        {
          key: 'overview',
          href: routes.analytics,
          children: [
            { key: 'analyticsDreps', href: analyticsHref('dreps') },
            { key: 'delegation', href: analyticsHref('delegation') },
            { key: 'actions', href: analyticsHref('governance-actions') },
            { key: 'bodies', href: analyticsHref('voting-bodies') },
            { key: 'earlyTreasury', href: earlyTreasuryPath },
          ],
        },
      ],
    },
    {
      key: 'organisations',
      links: [
        { key: 'mbos', href: mboDirectoryPath },
        { key: 'entities', href: entityDirectoryPath },
      ],
    },
    {
      key: 'learn',
      links: [
        { key: 'cip1694', href: routes.cip1694 },
        { key: 'constitution', href: routes.constitution },
        { key: 'actionTypes', href: actionTypesPath },
        { key: 'aiAgents', href: '/learn/ai-agents' },
        { key: 'api', href: '/learn/api' },
      ],
    },
    {
      key: 'takePart',
      links: [
        {
          key: 'votingCenter',
          href: account.votingCenter,
          children: [
            { key: 'vote', href: '/voting-center/vote' },
            { key: 'record', href: '/voting-center/record' },
          ],
        },
        { key: 'writeNote', href: account.note, wallet: true },
        // The claim form needs a DRep ID, so this starts at the directory.
        { key: 'claimProfile', href: account.claim(), wallet: true },
        { key: 'editProfile', href: account.edit, wallet: true },
        { key: 'createSurvey', href: `${routes.surveys}/new`, wallet: true },
        { key: 'linkSurvey', href: `${routes.surveys}/link`, wallet: true },
      ],
    },
    {
      key: 'account',
      links: [
        {
          key: 'notifications',
          href: '/notifications/settings',
          wallet: true,
        },
        { key: 'donations', href: account.myDonations, wallet: true },
      ],
    },
    {
      key: 'elsewhere',
      links: [
        { key: 'govtool', name: 'GovTool', href: external.govtool },
        { key: 'cardano', name: 'Cardano', href: external.cardano },
        { key: 'intersect', name: 'Intersect', href: external.intersect },
        {
          key: 'catalyst',
          name: 'Catalyst Explorer',
          href: external.catalystExplorer,
        },
        { key: 'lido', name: 'Lido Nation', href: external.lidoNation },
        { key: 'roadmap', href: '/roadmap' },
        { key: 'source', href: external.sourceCode },
        { key: 'support', href: external.support ?? '' },
        { key: 'translate', href: translationSiteUrl },
      ],
    },
  ];
  return groups.map((group) => ({
    ...group,
    links: group.links.filter(({ href }) => href),
  }));
}

/**
 * The pages of this site that the sitemap lists, in the order it shows them.
 * Links to other sites are not among the pages the markup describes, and a page
 * with two links is listed once, under the name of the first.
 */
export const sitemapPages = () =>
  sitemapGroups({ ...footerExternalUrls, govtool: '' })
    .flatMap(({ links }) => links)
    .flatMap(({ key, href, children = [] }) => [{ key, href }, ...children])
    .filter((link): link is { key: string; href: `/${string}` } =>
      link.href.startsWith('/'),
    )
    .filter(
      ({ href }, index, pages) =>
        pages.findIndex((page) => page.href === href) === index,
    );
