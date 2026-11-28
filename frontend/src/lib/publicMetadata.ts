import type { Metadata } from 'next';
import { locales, type Locale } from '@/constants/locales';

const publicOrigin = 'https://www.1694.io';

// Public canonicals never take their origin, path or query from a request.
export function publicRouteMetadata(
  locale: Locale,
  path: '/dreps/list',
): Pick<Metadata, 'alternates' | 'robots'> {
  return {
    alternates: {
      canonical: `${publicOrigin}/${locale}${path}`,
      languages: Object.fromEntries(
        locales.variants.map((language) => [
          language,
          `${publicOrigin}/${language}${path}`,
        ]),
      ),
    },
    robots: { index: true, follow: true },
  };
}
