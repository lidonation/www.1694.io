import { entityDirectoryPath } from '@/lib/entityRoutes';
import { actionTypesPath } from '@/lib/governanceActionTypes';
import { headerDestinations as routes } from './header.types';

// Enable only after #338's permission-safe feed and #410's journey checks land.
export const NOTES_FOOTER_ENABLED = false;

export const footerExploreLinks = [
  { key: 'dreps', href: routes.dreps },
  { key: 'offChain', href: routes.offChain },
  { key: 'onChain', href: routes.onChain },
  { key: 'surveys', href: routes.surveys },
  { key: 'analytics', href: routes.analytics },
  { key: 'pulse', href: routes.pulse },
  { key: 'aboutDreps', href: routes.aboutDreps },
  { key: 'cip1694', href: routes.cip1694 },
  { key: 'actionTypes', href: actionTypesPath },
  { key: 'aiAgents', href: '/learn/ai-agents' },
  { key: 'api', href: '/learn/api' },
  { key: 'notes', href: '/dreps/notes' },
  { key: 'mbos', href: '/cardano-mbos-groups' },
  { key: 'entities', href: entityDirectoryPath },
  { key: 'roadmap', href: '/roadmap' },
  { key: 'sitemap', href: '/sitemap' },
] as const;

export const translationSiteUrl = 'https://translate.2lovelaces.com/';

/** Named in the footer and as the site's schema.org publisher. */
export const lidoNationName = 'Lido Nation';

export const footerExternalUrls = {
  cardano: 'https://cardano.org',
  intersect: 'https://www.intersectmbo.org',
  catalystExplorer: 'https://catalystexplorer.com',
  lidoNation: 'https://www.lidonation.com',
  sourceCode: 'https://gitlab.2lovelaces.io/voltaire/www.1694.io',
} as const;
