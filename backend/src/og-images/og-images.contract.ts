import { z } from 'zod';

/**
 * Object types the /og endpoint serves. The OG type registry (#803) owns this
 * list; nothing outside the registry adds per-type branches.
 */
export const OG_IMAGE_TYPES = Symbol('OG_IMAGE_TYPES');
export const DEFAULT_OG_IMAGE_TYPES: readonly string[] = [];

/** Same-site branded fallback from the metadata helper (#791). */
export const OG_FALLBACK_PATH = '/og/1694-default.png';
/** Objects live in the existing RustFS bucket under this prefix. */
export const OG_KEY_PREFIX = 'og';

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

export const ogImageKey = (type: string, id: string, hash: string) =>
  `${OG_KEY_PREFIX}/${type}/${encodeURIComponent(id)}/${hash}.png`;

export const ogImagePath = (type: string, id: string, hash: string) =>
  `/og/${type}/${encodeURIComponent(id)}/${hash}.png`;
