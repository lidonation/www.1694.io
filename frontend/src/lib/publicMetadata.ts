import type { Metadata } from 'next';
import { locales, type Locale } from '@/constants/locales';

const publicOrigin = 'https://www.1694.io';

// Public canonicals never take their origin, path or query from a request.
export function publicRouteMetadata(
  locale: Locale,
  path: '/dreps/list' | `/dreps/${string}`,
  // A code-normalized query for a view of the route, never the raw request.
  variant: { query: string; indexable: boolean } = {
    query: '',
    indexable: true,
  },
): Pick<Metadata, 'alternates' | 'robots'> {
  const url = (language: Locale) =>
    `${publicOrigin}/${language}${path}${variant.query && `?${variant.query}`}`;
  return {
    alternates: {
      canonical: url(locale),
      languages: Object.fromEntries(
        locales.variants.map((language) => [language, url(language)]),
      ),
    },
    robots: { index: variant.indexable, follow: true },
  };
}
