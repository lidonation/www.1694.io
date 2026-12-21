import type { OgTypeDefinition } from '../og-type';

/**
 * Every OG type the worker renders, one file per type in this folder (#803).
 * Each name must also be in `OG_TYPE_NAMES` (packages/og-queue/src/og-types.ts);
 * the module checks both lists at boot. Types arrive with #794 onwards.
 */
export const OG_TYPE_DEFINITIONS: readonly OgTypeDefinition<any>[] = [];
