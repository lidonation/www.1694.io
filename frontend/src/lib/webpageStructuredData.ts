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
  locale: Locale;
  path: PublicMetadataPath;
  /** The same decision the route's robots metadata publishes. */
  indexable: boolean;
  /** The page title the visitor sees. */
  name: string;
  /** Language of the content, not of the interface; null when unknown. */
  inLanguage: string | null;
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
  locale,
  path,
  indexable,
  name,
  inLanguage,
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
      '@type': 'WebPage',
      '@id': canonical,
      url: canonical,
      name,
      inLanguage,
      isPartOf: reference(isPartOf),
      breadcrumb: reference(breadcrumb),
      mainEntity: reference(subject),
    },
    isPartOf,
    breadcrumb,
    subject,
  ];
  return {
    '@context': 'https://schema.org',
    '@graph': nodes.filter((node) => node !== undefined).map(knownFields),
  };
}

function website(): GraphNode {
  const url = `${publicOrigin()}/`;
  return {
    '@type': 'WebSite',
    '@id': `${url}#website`,
    url,
    name: siteName,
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
