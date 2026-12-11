import type { Locale } from '@/constants/locales';
import { siteName } from './brandMetadata';
import { CIP_NAME, CIP_SOURCE } from './cip1694/markdown';
import type { CipReaderState } from './cip1694/types';
import { publicCanonical, publicOrigin } from './publicMetadata';

const context = { '@context': 'https://schema.org' } as const;

export function websiteData() {
  const url = `${publicOrigin()}/`;
  return {
    ...context,
    '@type': 'WebSite' as const,
    '@id': `${url}#website`,
    url,
    name: siteName,
  };
}

function breadcrumbs(
  home: string,
  canonical: string,
  names: readonly [string, string],
) {
  return {
    '@type': 'BreadcrumbList' as const,
    '@id': `${canonical}#breadcrumbs`,
    itemListElement: [home, canonical].map((item, index) => ({
      '@type': 'ListItem' as const,
      position: index + 1,
      name: names[index],
      item,
    })),
  };
}

export function aboutDrepsData(
  locale: Locale,
  names: readonly [string, string],
) {
  const canonical = publicCanonical(locale, '/dreps');
  return {
    ...context,
    ...breadcrumbs(publicCanonical(locale, '/'), canonical, names),
  };
}

export function cipReaderData(
  locale: Locale,
  homeName: string,
  state: CipReaderState,
) {
  if (state.kind !== 'ready') return null;
  const home = publicCanonical(locale, '/');
  const canonical = publicCanonical(locale, '/learn/cip-1694');
  const { title, created, changedAt } = state.document;
  return {
    ...context,
    '@type': 'WebPage' as const,
    '@id': canonical,
    url: canonical,
    name: CIP_NAME,
    breadcrumb: breadcrumbs(home, canonical, [homeName, CIP_NAME]),
    mainEntity: {
      '@type': 'TechArticle' as const,
      '@id': CIP_SOURCE,
      url: CIP_SOURCE,
      headline: title,
      inLanguage: 'en',
      dateCreated: created,
      dateModified: changedAt,
    },
  };
}

export type WebpageStructuredData = NonNullable<
  ReturnType<typeof websiteData | typeof aboutDrepsData | typeof cipReaderData>
>;
