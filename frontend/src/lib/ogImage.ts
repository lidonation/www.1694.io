/** Open Graph image resolution: one place decides which preview image a route gets. */

import type { Locale } from '@/constants/locales';
import {
  OG_DEFAULT_LOCALE,
  OG_TYPE_NAMES,
  ogImagePath,
} from '../../../packages/og-queue/src/og-types';

export type OgImage = {
  url: string;
  width: number;
  height: number;
  alt: string;
};

export const OG_IMAGE_WIDTH = 1200;
export const OG_IMAGE_HEIGHT = 630;

/** Branded static card used whenever no object-specific image exists. */
export const OG_FALLBACK_IMAGE: OgImage = {
  url: '/og/1694-default.png',
  width: OG_IMAGE_WIDTH,
  height: OG_IMAGE_HEIGHT,
  alt: '1694.io — Cardano governance, in the open',
};

/**
 * Fixed artwork for the learn pages (CIP-1694, the Constitution, about
 * DReps), drawn to the Penpot board "OG — Section — Learn" (#801). Static:
 * these pages never change their card, so nothing is queued. One file per
 * language; `alt` is the page's own title, as for rendered cards.
 */
export const ogLearnImage = (locale: Locale, alt: string): OgImage => ({
  url: `/og/section-learn${locale === OG_DEFAULT_LOCALE ? '' : `.${locale}`}.png`,
  width: OG_IMAGE_WIDTH,
  height: OG_IMAGE_HEIGHT,
  alt,
});

/** Object kinds that will get their own rendered card once registered (#794 onwards). */
export type OgImageType =
  | 'section'
  | 'drep'
  | 'voter'
  | 'governance-action'
  | 'governance-action-work'
  | 'budget-proposal'
  | 'funded-entity'
  | 'survey'
  | 'note';

/** What a page knows about the object it shows; `hash` is the stored image hash, if any. */
export type OgImageRequest = {
  type: OgImageType;
  /** The object's id as the OG queue keys it; required for its own image. */
  id?: string | null;
  hash?: string | null;
  alt?: string;
};

/**
 * The object's own rendered card when its type is in the OG type registry
 * (#803) and the page has its id and stored hash; else the branded card.
 * The registry decides which types have images, so there is no per-type
 * branching here: a new type needs no change to this helper. While a page's
 * own language is not rendered yet, its link leads to the English image.
 */
export function resolveOgImage(
  request: OgImageRequest | null | undefined,
  locale: Locale,
  registered: readonly string[] = OG_TYPE_NAMES,
): OgImage {
  if (!request?.hash || !request.id || !registered.includes(request.type))
    return OG_FALLBACK_IMAGE;
  return {
    url: ogImagePath(request.type, request.id, request.hash, locale),
    width: OG_IMAGE_WIDTH,
    height: OG_IMAGE_HEIGHT,
    alt: request.alt || OG_FALLBACK_IMAGE.alt,
  };
}
