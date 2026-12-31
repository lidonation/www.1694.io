import type { Metadata } from 'next';
import { locales, type Locale } from '@/constants/locales';
import { siteName } from '@/lib/brandMetadata';
import {
  OG_FALLBACK_IMAGE,
  resolveOgImage,
  type OgImage,
  type OgImageRequest,
} from '@/lib/ogImage';

export type PublicMetadataPath =
  | '/'
  | '/sitemap'
  | '/roadmap'
  | '/analytics/treasury-before-governance'
  | '/dreps'
  | '/learn/ai-agents'
  | '/learn/api'
  | '/learn/cardano-governance-action-types'
  | '/learn/cip-1694'
  | '/learn/cardano-governance-constitution'
  | `/dreps/${string}`
  | '/cardano-governance-actions'
  | `/cardano-governance-actions/${string}`
  | '/cardano-governance-surveys'
  | `/cardano-governance-surveys/${string}`
  | '/cardano-governance-proposals'
  | `/cardano-governance-proposals/${string}`
  | '/cardano-treasury-funded-entities'
  | `/cardano-treasury-funded-entities/${string}`
  | '/cardano-mbos-groups'
  | `/cardano-mbos-groups/${string}`
  | `/voters/${string}`;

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

/** Ad-click and campaign tags never change a page, so they do not block indexing. */
export const isTrackingParam = (key: string) =>
  key === 'gclid' || key === 'fbclid' || key.startsWith('utm_');

// Only routes with verified localized main content belong in this inventory.
export function publicRouteLanguages(path: string): readonly Locale[] {
  return ['/', '/dreps', '/dreps/list'].includes(path) ? locales.variants : [];
}

/** The canonical URL of a localized public route; `query` is code-normalized. */
export function publicCanonical(
  locale: Locale,
  path: PublicMetadataPath,
  query = '',
) {
  return publicUrl(publicOrigin(), locale, path, query);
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

/** Open Graph wants language_TERRITORY; the territory only names the script or main audience. */
const OG_LOCALES: Record<Locale, string> = {
  en: 'en_US',
  de: 'de_DE',
  ja: 'ja_JP',
  sw: 'sw_KE',
  zh: 'zh_CN',
  vi: 'vi_VN',
};

export type PublicOgInput = {
  locale: Locale;
  title: string;
  description?: string;
  url: string;
  type?: 'website' | 'article' | 'profile';
  /** The object's image request; ignored unless `readable`. */
  image?: OgImageRequest | null;
  /** A fixed card (e.g. the learn artwork) used instead of `image`. */
  card?: OgImage;
  /** False for private or gated content: always the generic card. */
  readable?: boolean;
};

/** Full Open Graph and Twitter card metadata for one route. */
export function publicOgMetadata({
  locale,
  title,
  description,
  url,
  type = 'website',
  image,
  card,
  readable = true,
}: PublicOgInput): Pick<Metadata, 'openGraph' | 'twitter'> {
  const chosen = readable
    ? (card ?? resolveOgImage(image, locale))
    : OG_FALLBACK_IMAGE;
  const images = [{ ...chosen }];
  return {
    openGraph: {
      title,
      description,
      url,
      type,
      siteName,
      locale: OG_LOCALES[locale],
      images,
    },
    twitter: { card: 'summary_large_image', title, description, images },
  };
}

/** Site-wide defaults for routes that set no card of their own. */
export const defaultOgMetadata = (locale: Locale) =>
  ({
    openGraph: {
      type: 'website',
      siteName,
      locale: OG_LOCALES[locale],
      images: [{ ...OG_FALLBACK_IMAGE }],
    },
    twitter: {
      card: 'summary_large_image',
      images: [{ ...OG_FALLBACK_IMAGE }],
    },
  }) satisfies Pick<Metadata, 'openGraph' | 'twitter'>;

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
