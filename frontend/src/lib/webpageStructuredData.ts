import { footerExternalUrls, lidoNationName } from '@/components/layout/footer';
import type { BreadcrumbItem } from '@/components/ui/navigation.types';
import type { Locale } from '@/constants/locales';
import { siteName } from './brandMetadata';
import {
  historyAuthor,
  type HistoryComment,
  type HistoryPage,
} from './cip1694/history';
import { CIP_NAME, CIP_SOURCE } from './cip1694/markdown';
import type { CipReaderState } from './cip1694/types';
import {
  actionTypeHref,
  actionTypesPath,
  type ActionTypeDefinition,
} from './governanceActionTypes';
import { listSearchParam } from './listSearch';
import {
  publicCanonical,
  publicOrigin,
  type PublicMetadataPath,
} from './publicMetadata';
import { earlyTreasuryPath } from './analyticsAddress';
import { analyticsTrail, learnTrail } from './pageTrails';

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
  type?: 'WebPage' | 'ProfilePage' | 'AboutPage' | 'CollectionPage';
  locale: Locale;
  path: PublicMetadataPath;
  /** The query of the canonical address, when the route publishes one. */
  query?: string;
  /** The same decision the route's robots metadata publishes. */
  indexable: boolean;
  /** The page title the visitor sees; null when it is only a placeholder. */
  name: string | null;
  /** The lead text the visitor reads below the title. */
  description?: string;
  /** Language of the content, not of the interface; null when unknown. */
  inLanguage: string | null;
  /**
   * Who publishes the page. Only for the site and its editorial pages: a page
   * about a record or a document published elsewhere leaves it out.
   */
  publisher?: GraphNode;
  isPartOf?: GraphNode;
  /** The items of the visible breadcrumb, ending in the page itself. */
  trail?: readonly BreadcrumbItem[];
  /**
   * The page's main subject, or 'none' when the page has none or does not
   * describe it yet. Null or undefined means its read failed, the record is
   * missing or its identity is not verified, and publishes nothing.
   */
  mainEntity: GraphNode | 'none' | null | undefined;
  /** Nodes that point at the subject themselves; null for one it does not have. */
  related?: readonly (GraphNode | null)[];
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
 * The published levels of a trail, or undefined when fewer than two remain or
 * the page itself has no name. A level without a page of its own is left out,
 * never given an address.
 */
function breadcrumbs(
  locale: Locale,
  canonical: string,
  trail: readonly BreadcrumbItem[],
): GraphNode | undefined {
  if (!trail.at(-1)?.label.trim()) return undefined;
  const home = publicCanonical(locale, '/');
  const levels = trail.flatMap(({ label, href }, index) => {
    let item = href && `${home}${href === '/' ? '' : href}`;
    if (index === trail.length - 1) item = canonical;
    const name = label.trim();
    return name && item ? [{ name, item }] : [];
  });
  if (levels.length < 2) return undefined;
  return {
    '@type': 'BreadcrumbList',
    '@id': `${canonical}#breadcrumbs`,
    itemListElement: levels.map((level, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      ...level,
    })),
  };
}

/** How to search a public list, or undefined for a page that is not one. */
function searchAction(locale: Locale, path: PublicMetadataPath) {
  const param = listSearchParam(path);
  if (!param) return undefined;
  return {
    '@type': 'SearchAction',
    target: {
      '@type': 'EntryPoint',
      urlTemplate: `${publicCanonical(locale, path)}?${param}={search_term_string}`,
    },
    'query-input': 'required name=search_term_string',
  };
}

/**
 * The page's whole schema.org markup, or null when nothing may be published.
 * Rules: docs/specs/437-webpage-json-ld.md.
 */
export function pageGraph({
  type = 'WebPage',
  locale,
  path,
  query,
  indexable,
  name,
  description,
  inLanguage,
  publisher,
  isPartOf,
  trail,
  mainEntity,
  related = [],
}: PageGraphInput): PageGraph | null {
  if (!indexable || !mainEntity) return null;
  const canonical = publicCanonical(locale, path, query);
  const breadcrumb = trail && breadcrumbs(locale, canonical, trail);
  const subject = mainEntity === 'none' ? undefined : mainEntity;
  const reference = (node?: GraphNode) => node && { '@id': node['@id'] };
  const nodes: (GraphNode | null | undefined)[] = [
    {
      '@type': type,
      '@id': canonical,
      url: canonical,
      name,
      description,
      inLanguage,
      publisher: reference(publisher),
      isPartOf: reference(isPartOf),
      breadcrumb: reference(breadcrumb),
      mainEntity: reference(subject),
      potentialAction: searchAction(locale, path),
    },
    publisher,
    isPartOf,
    breadcrumb,
    subject,
    ...related,
  ];
  return {
    '@context': 'https://schema.org',
    '@graph': nodes.filter((node) => !!node).map(knownFields),
  };
}

/** One row of a list: the name it shows and its page's address below the locale. */
export type ListedPage = {
  /** Left out when the row shows only a placeholder or an unverified name. */
  name?: string | null;
  path: `/${string}`;
};

/**
 * The markup of a list page: the rows in the server HTML, in the order shown.
 * An unread list and an empty one publish nothing.
 */
export function listGraph({
  items,
  ...page
}: Omit<PageGraphInput, 'type' | 'mainEntity'> & {
  items: readonly ListedPage[] | null | undefined;
}): PageGraph | null {
  const { locale, path, query } = page;
  const home = publicCanonical(locale, '/');
  return pageGraph({
    ...page,
    type: 'CollectionPage',
    mainEntity: items?.length
      ? {
          '@type': 'ItemList',
          '@id': `${publicCanonical(locale, path, query)}#list`,
          itemListElement: items.map((item, index) => {
            const name = item.name?.trim();
            return {
              '@type': 'ListItem',
              position: index + 1,
              ...(name && { name }),
              url: `${home}${item.path}`,
            };
          }),
        }
      : null,
  });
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
  labels: { home: string; learn: string; title: string; lead: string },
) {
  return pageGraph({
    locale,
    path: '/dreps',
    indexable: true,
    name: labels.title,
    description: labels.lead,
    inLanguage: locale,
    publisher: sitePublisher,
    trail: learnTrail(labels.home, labels.learn, labels.title),
    mainEntity: {
      '@type': 'DefinedTerm',
      '@id': `${publicOrigin()}/dreps#drep`,
      name: 'DRep',
      // The lead is the page's definition of a DRep.
      description: labels.lead,
    },
  });
}

/** One `@id` per type of governance action, the same in every language. */
export const actionTypeNodeId = (type: ActionTypeDefinition['type']) =>
  `${publicOrigin()}${actionTypeHref(type)}`;

export function actionTypesData(
  locale: Locale,
  indexable: boolean,
  labels: { home: string; learn: string; title: string; lead: string },
  definitions: readonly ActionTypeDefinition[],
) {
  const canonical = publicCanonical(locale, actionTypesPath);
  return pageGraph({
    locale,
    path: actionTypesPath,
    indexable,
    name: labels.title,
    description: labels.lead,
    inLanguage: locale,
    publisher: sitePublisher,
    trail: learnTrail(labels.home, labels.learn, labels.title),
    mainEntity: {
      '@type': 'CategoryCodeSet',
      '@id': `${publicOrigin()}${actionTypesPath}#types`,
      name: labels.title,
      hasCategoryCode: definitions.map(
        ({ type, name, what, votes, effect }) => ({
          '@type': 'CategoryCode',
          '@id': actionTypeNodeId(type),
          name,
          description: `${what} ${votes} ${effect}`,
          url: `${canonical}#${type}`,
        }),
      ),
    },
  });
}

/** The tools are left out: their descriptions are written for the agent. */
export function agentsPageData(
  locale: Locale,
  indexable: boolean,
  labels: { home: string; learn: string; title: string; lead: string },
) {
  return pageGraph({
    locale,
    path: '/learn/ai-agents',
    indexable,
    name: labels.title,
    description: labels.lead,
    inLanguage: locale,
    publisher: sitePublisher,
    trail: learnTrail(labels.home, labels.learn, labels.title),
    mainEntity: 'none',
  });
}

/** The endpoints are left out: the browser reads them from the API. */
export function apiDocsPageData(
  locale: Locale,
  indexable: boolean,
  labels: { home: string; learn: string; title: string; lead: string },
) {
  return pageGraph({
    locale,
    path: '/learn/api',
    indexable,
    name: labels.title,
    description: labels.lead,
    inLanguage: locale,
    publisher: sitePublisher,
    trail: learnTrail(labels.home, labels.learn, labels.title),
    mainEntity: 'none',
  });
}

/** The payments are left out: the browser reads them from the API. */
export function earlyTreasuryData(
  locale: Locale,
  indexable: boolean,
  labels: { home: string; analytics: string; title: string; lead: string },
) {
  return pageGraph({
    locale,
    path: earlyTreasuryPath,
    indexable,
    name: labels.title,
    description: labels.lead,
    inLanguage: locale,
    publisher: sitePublisher,
    trail: analyticsTrail(labels.home, labels.analytics, labels.title),
    mainEntity: 'none',
  });
}

/** The project activity is left out: the browser loads it after the page. */
export function roadmapData(
  locale: Locale,
  indexable: boolean,
  labels: { title: string; lead: string },
) {
  return pageGraph({
    type: 'AboutPage',
    locale,
    path: '/roadmap',
    indexable,
    name: labels.title,
    description: labels.lead,
    inLanguage: locale,
    publisher: sitePublisher,
    mainEntity: 'none',
  });
}

/** A comment is described by its original on GitHub, without its text. */
function cipComment(comment: HistoryComment): GraphNode {
  const author = historyAuthor(comment);
  return {
    '@type': 'Comment',
    '@id': comment.url,
    url: comment.url,
    datePublished: comment.createdAt,
    ...(author && { author: { '@type': 'Person', ...author } }),
  };
}

function cipArticle(
  state: CipReaderState,
  history: HistoryPage | null,
): GraphNode | null {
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
    comment: history?.comments.map(cipComment),
  };
}

/** `history` is the page of the archive in the server HTML, null when unread. */
export function cipReaderData(
  locale: Locale,
  labels: { home: string; learn: string },
  state: CipReaderState,
  history: HistoryPage | null,
) {
  return pageGraph({
    locale,
    path: '/learn/cip-1694',
    indexable: true,
    name: CIP_NAME,
    // The document is English in every interface language.
    inLanguage: 'en',
    trail: learnTrail(labels.home, labels.learn, CIP_NAME),
    mainEntity: cipArticle(state, history),
  });
}
