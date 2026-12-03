import type { Metadata } from 'next';
import { locales, type Locale } from '@/constants/locales';

export type PublicMetadataPath =
  | '/'
  | '/dreps'
  | '/learn/cip-1694'
  | `/dreps/${string}`
  | '/cardano-governance-actions'
  | '/cardano-governance-proposals'
  | `/cardano-governance-proposals/${string}`;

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
    `${origin}/${language}${path === '/' ? '' : path}${variant.query && `?${variant.query}`}`;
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
