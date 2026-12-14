import type { Metadata } from 'next';
import { locales, type Locale } from '@/constants/locales';

export type PublicMetadataPath =
  | '/'
  | '/dreps'
  | '/learn/cip-1694'
  | '/learn/cardano-governance-constitution'
  | `/dreps/${string}`
  | '/cardano-governance-actions'
  | '/cardano-governance-surveys'
  | '/cardano-governance-proposals'
  | `/cardano-governance-proposals/${string}`
  | `/cardano-treasury-funded-entities/${string}`;

export function publicOrigin(): string {
  const configured = process.env.SITE_ORIGIN ?? 'https://www.1694.io';
  const url = new URL(configured);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      'SITE_ORIGIN must be an HTTPS origin without credentials, path, query or fragment',
    );
  }
  return url.origin;
}

// Only routes with verified localized main content belong in this inventory.
export function publicRouteLanguages(path: string): readonly Locale[] {
  return ['/', '/dreps', '/dreps/list'].includes(path) ? locales.variants : [];
}

/** The canonical URL of a localized public route, without a query string. */
export function publicCanonical(locale: Locale, path: PublicMetadataPath) {
  return publicUrl(publicOrigin(), locale, path, '');
}

function publicUrl(
  origin: string,
  locale: Locale,
  path: PublicMetadataPath,
  query: string,
) {
  return `${origin}/${locale}${path === '/' ? '' : path}${query && `?${query}`}`;
}

export function publicRouteMetadata(
  locale: Locale,
  path: PublicMetadataPath,
  // Code-normalized state, never a raw request URL or query string.
  variant: { query: string; indexable: boolean } = {
    query: '',
    indexable: true,
  },
): Pick<Metadata, 'alternates' | 'robots'> {
  const origin = publicOrigin();
  const url = (language: Locale) =>
    publicUrl(origin, language, path, variant.query);
  const languages = variant.indexable ? publicRouteLanguages(path) : [];
  return {
    alternates: {
      canonical: url(locale),
      ...(languages.length
        ? {
            languages: Object.fromEntries(
              languages.map((language) => [language, url(language)]),
            ),
          }
        : {}),
    },
    robots: { index: variant.indexable, follow: true },
  };
}

const META_DESCRIPTION_LIMIT = 160;

/** Collapses whitespace and cuts at a word boundary within search snippet length. */
export function metaDescription(text: string | null): string | undefined {
  const flat = text?.replace(/\s+/g, ' ').trim();
  if (!flat) return undefined;
  if (flat.length <= META_DESCRIPTION_LIMIT) return flat;
  const cut = flat.slice(0, META_DESCRIPTION_LIMIT - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > 0 ? cut.slice(0, space) : cut).trimEnd()}…`;
}
