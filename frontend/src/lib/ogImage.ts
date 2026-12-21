/** Open Graph image resolution: one place decides which preview image a route gets. */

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

/** Object kinds that will get their own rendered card. */
export type OgImageType =
  | 'drep'
  | 'governance-action'
  | 'proposal'
  | 'funded-entity'
  | 'survey'
  | 'note';

/** What a page knows about the object it shows; `hash` is the stored image hash, if any. */
export type OgImageRequest = {
  type: OgImageType;
  hash?: string | null;
  alt?: string;
};

type OgImageResolver = (request: OgImageRequest & { hash: string }) => OgImage;

/**
 * Per-type resolvers. Empty until the type registry and rendered images
 * land (Rich OG 1.4 and later); every type falls back to the branded card.
 */
const registry: Partial<Record<OgImageType, OgImageResolver>> = {};

export function resolveOgImage(request?: OgImageRequest | null): OgImage {
  if (!request?.hash) return OG_FALLBACK_IMAGE;
  const resolve = registry[request.type];
  return resolve
    ? resolve({ ...request, hash: request.hash })
    : OG_FALLBACK_IMAGE;
}
