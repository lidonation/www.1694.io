import { z } from 'zod';
import {
  OG_DEFAULT_LOCALE,
  OG_LOCALES,
  OG_TYPE_NAMES,
  type OgLocale,
} from './queue';

/**
 * Object types the /og endpoint serves: the OG type registry's names (#803),
 * the same list the queue worker renders. Nothing here branches on type.
 */
export const OG_IMAGE_TYPES = Symbol('OG_IMAGE_TYPES');
export const DEFAULT_OG_IMAGE_TYPES: readonly string[] = OG_TYPE_NAMES;

/** Same-site branded fallback from the metadata helper (#791). */
export const OG_FALLBACK_PATH = '/og/1694-default.png';
export {
  OG_DEFAULT_LOCALE,
  OG_KEY_PREFIX,
  OG_LOCALES,
  ogImageKey,
  ogImagePath,
  type OgLocale,
} from './queue';

export const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';
export const REDIRECT_CACHE =
  'public, max-age=300, stale-while-revalidate=86400';

export const ogTypeSchema = z.string().regex(/^[a-z][a-z0-9-]{0,39}$/);
export const ogIdSchema = z.string().regex(/^[A-Za-z0-9_.:#~-]{1,200}$/);
export const ogHashSchema = z.string().regex(/^[0-9a-f]{16,64}$/);

export const ogLocaleSchema = z.enum(OG_LOCALES);
/** `<hash>.png` in the default language, `<hash>.ja.png` in another. */
export function parseOgFile(file: string) {
  const [, hash, suffix] = /^([^.]+)(?:\.([a-z]{2}))?\.png$/.exec(file) ?? [];
  const locale = ogLocaleSchema.safeParse(suffix ?? OG_DEFAULT_LOCALE);
  if (!ogHashSchema.safeParse(hash).success || !locale.success) return null;
  // The default language has one spelling: no suffix.
  return suffix === OG_DEFAULT_LOCALE ? null : { hash, locale: locale.data };
}

export type OgImageRecord = {
  type: string;
  id: string;
  hash: string;
  locale: OgLocale;
  renderedAt: string;
  size: number;
};
