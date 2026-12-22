import {
  accountDestinations as account,
  headerDestinations as routes,
} from '@/components/layout/header.types';
import { footerExternalUrls, NOTES_FOOTER_ENABLED } from '../layout/footer';
import { entityDirectoryPath } from '@/lib/entityRoutes';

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
            { key: 'analyticsDreps', href: '/analytics/dreps' },
            { key: 'delegation', href: '/analytics/delegation' },
            { key: 'actions', href: '/analytics/governance-actions' },
            { key: 'bodies', href: '/analytics/voting-bodies' },
          ],
        },
      ],
    },
    {
      key: 'organisations',
      links: [
        { key: 'mbos', href: '/cardano-mbos-groups' },
        { key: 'entities', href: entityDirectoryPath },
      ],
    },
    {
      key: 'learn',
      links: [
        { key: 'cip1694', href: routes.cip1694 },
        { key: 'constitution', href: routes.constitution },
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
        {
          key: 'createProfile',
          href: '/dreps/workflow/profile/new',
          wallet: true,
        },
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
        { key: 'source', href: external.sourceCode },
        { key: 'support', href: external.support ?? '' },
        { key: 'translate', href: 'https://translate.2lovelaces.com/' },
      ],
    },
  ];
  return groups.map((group) => ({
    ...group,
    links: group.links.filter(({ href }) => href),
  }));
}
