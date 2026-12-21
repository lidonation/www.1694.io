import { z } from 'zod';
import { OG_TYPE_NAMES } from './queue';

/**
 * Object types the /og endpoint serves: the OG type registry's names (#803),
 * the same list the queue worker renders. Nothing here branches on type.
 */
export const OG_IMAGE_TYPES = Symbol('OG_IMAGE_TYPES');
export const DEFAULT_OG_IMAGE_TYPES: readonly string[] = OG_TYPE_NAMES;

/** Same-site branded fallback from the metadata helper (#791). */
export const OG_FALLBACK_PATH = '/og/1694-default.png';
export { OG_KEY_PREFIX, ogImageKey, ogImagePath } from './queue';

export const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';
export const REDIRECT_CACHE =
  'public, max-age=300, stale-while-revalidate=86400';

export const ogTypeSchema = z.string().regex(/^[a-z][a-z0-9-]{0,39}$/);
export const ogIdSchema = z.string().regex(/^[A-Za-z0-9_.:#~-]{1,200}$/);
export const ogHashSchema = z.string().regex(/^[0-9a-f]{16,64}$/);

export type OgImageRecord = {
  type: string;
  id: string;
  hash: string;
  renderedAt: string;
  size: number;
};
