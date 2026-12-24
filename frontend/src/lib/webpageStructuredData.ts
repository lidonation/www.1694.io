import { footerExternalUrls, lidoNationName } from '@/components/layout/footer';
import type { Locale } from '@/constants/locales';
import { siteName } from './brandMetadata';
import { CIP_NAME, CIP_SOURCE } from './cip1694/markdown';
import type { CipReaderState } from './cip1694/types';
import {
  publicCanonical,
  publicOrigin,
  type PublicMetadataPath,
} from './publicMetadata';

/** One schema.org node. Unknown fields may be passed empty; they are left out. */
export type GraphNode = {
  '@type': string;
  '@id': string;
  [field: string]: unknown;
};

export type PageGraph = {
  '@context': 'https://schema.org';
  '@graph': GraphNode[];
};

type PageGraphInput = {
  /** A more specific page type, when the page is one. */
  type?: 'WebPage' | 'ProfilePage';
  locale: Locale;
  path: PublicMetadataPath;
  /** The same decision the route's robots metadata publishes. */
  indexable: boolean;
  /** The page title the visitor sees; null when it is only a placeholder. */
  name: string | null;
  /** Language of the content, not of the interface; null when unknown. */
  inLanguage: string | null;
  /**
   * Who publishes the page. Only for the site and its editorial pages: a page
   * about a record or a document published elsewhere leaves it out.
   */
  publisher?: GraphNode;
  isPartOf?: GraphNode;
  breadcrumb?: GraphNode;
  /**
   * The page's main subject, or 'none' when the page has no subject. Null or
   * undefined means its read failed, the record is missing or its identity is
   * not verified, and publishes nothing.
   */
  mainEntity: GraphNode | 'none' | null | undefined;
};

function knownFields(node: GraphNode): GraphNode {
  const known = Object.entries(node).filter(
    ([, value]) =>
      value !== undefined &&
      value !== null &&
      value !== '' &&
      !(Array.isArray(value) && value.length === 0),
  );
  return Object.fromEntries(known) as GraphNode;
}

/**
 * The page's whole schema.org markup, or null when nothing may be published.
 * Rules: docs/specs/437-webpage-json-ld.md.
 */
export function pageGraph({
  type = 'WebPage',
  locale,
  path,
  indexable,
  name,
  inLanguage,
  publisher,
  isPartOf,
  breadcrumb,
  mainEntity,
}: PageGraphInput): PageGraph | null {
  if (!indexable || !mainEntity) return null;
  const canonical = publicCanonical(locale, path);
  const subject = mainEntity === 'none' ? undefined : mainEntity;
  const reference = (node?: GraphNode) => node && { '@id': node['@id'] };
  const nodes: (GraphNode | undefined)[] = [
    {
      '@type': type,
      '@id': canonical,
      url: canonical,
      name,
      inLanguage,
      publisher: reference(publisher),
      isPartOf: reference(isPartOf),
      breadcrumb: reference(breadcrumb),
      mainEntity: reference(subject),
    },
    publisher,
    isPartOf,
    breadcrumb,
    subject,
  ];
  return {
    '@context': 'https://schema.org',
    '@graph': nodes.filter((node) => node !== undefined).map(knownFields),
  };
}

/** The organisation that publishes 1694.io, also named in the footer. */
const sitePublisher: GraphNode = {
  '@type': 'Organization',
  '@id': `${footerExternalUrls.lidoNation}/#organization`,
  name: lidoNationName,
  url: footerExternalUrls.lidoNation,
  logo: `${footerExternalUrls.lidoNation}/img/llogo-transparent.png`,
};

/**
 * Refers to the publisher by `@id` only, so a page that includes this node must
 * also pass `publisher`.
 */
function website(): GraphNode {
  const url = `${publicOrigin()}/`;
  return {
    '@type': 'WebSite',
    '@id': `${url}#website`,
    url,
    name: siteName,
    publisher: { '@id': sitePublisher['@id'] },
  };
}

function breadcrumbs(
  locale: Locale,
  path: PublicMetadataPath,
  names: readonly [string, string],
): GraphNode {
  const canonical = publicCanonical(locale, path);
  return {
    '@type': 'BreadcrumbList',
    '@id': `${canonical}#breadcrumbs`,
    itemListElement: [publicCanonical(locale, '/'), canonical].map(
      (item, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: names[index],
        item,
      }),
    ),
  };
}

export function homeData(locale: Locale, title: string) {
  return pageGraph({
    locale,
    path: '/',
    indexable: true,
    name: title,
    inLanguage: locale,
    publisher: sitePublisher,
    isPartOf: website(),
    mainEntity: 'none',
  });
}

export function aboutDrepsData(
  locale: Locale,
  names: readonly [string, string],
) {
  const path = '/dreps';
  return pageGraph({
    locale,
    path,
    indexable: true,
    name: names[1],
    inLanguage: locale,
    publisher: sitePublisher,
    breadcrumb: breadcrumbs(locale, path, names),
    mainEntity: 'none',
  });
}

function cipArticle(state: CipReaderState): GraphNode | null {
  if (state.kind !== 'ready') return null;
  const { title, created, changedAt } = state.document;
  return {
    '@type': 'TechArticle',
    '@id': CIP_SOURCE,
    url: CIP_SOURCE,
    headline: title,
    inLanguage: 'en',
    dateCreated: created,
    dateModified: changedAt,
  };
}

export function cipReaderData(
  locale: Locale,
  homeName: string,
  state: CipReaderState,
) {
  const path = '/learn/cip-1694';
  return pageGraph({
    locale,
    path,
    indexable: true,
    name: CIP_NAME,
    // The document is English in every interface language.
    inLanguage: 'en',
    breadcrumb: breadcrumbs(locale, path, [homeName, CIP_NAME]),
    mainEntity: cipArticle(state),
  });
}
