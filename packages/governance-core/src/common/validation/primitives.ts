import { z } from 'zod';

/**
 * Integer given as a JSON number or as a decimal string (query, params,
 * multipart fields). Same acceptance as Nest's ParseIntPipe for strings:
 * optional leading minus, digits only, no whitespace or decimals.
 */
export const intLike = z.union(
  [
    z.number().int(),
    z
      .string()
      .regex(/^-?\d+$/)
      .transform(Number),
  ],
  { error: 'Expected an integer' },
);

/** Positive integer (ids, page numbers). */
export const positiveIntLike = intLike.pipe(z.number().int().min(1));

/** Non-negative integer. */
export const nonNegativeIntLike = intLike.pipe(z.number().int().min(0));

/** Paging integer with a default when the key is absent. */
export const pageNumber = (fallback: number) =>
  positiveIntLike.optional().default(fallback);

/** Page size with a default and an upper bound. */
export const pageSize = (fallback: number, max = 100) =>
  intLike.pipe(z.number().int().min(1).max(max)).optional().default(fallback);

/** Any non-empty string, bounded so a path/query value cannot be huge. */
export const requiredString = z.string().min(1).max(2048);

/** Identifier used in a route segment (voter id, drep id, stake key, hash). */
export const routeId = z.string().min(1).max(512);

/** Optional string; also accepts `null`, which reaches the handler as undefined. */
export const optionalString = z
  .string()
  .nullish()
  .transform((value) => value ?? undefined);

/**
 * Query value that may be repeated (`?a=1&a=2`) or given once; always an array.
 * Comma separated values are left as they are.
 */
export const stringList = z
  .union([z.string(), z.array(z.string())])
  .transform((value) => (Array.isArray(value) ? value : [value]));

/** Hex string, e.g. CBOR, keys, signatures. */
export const hexString = z
  .string()
  .min(1)
  .regex(/^[0-9a-fA-F]+$/, 'Expected a hex string');

/** Hex string with an even number of characters (whole bytes). */
export const hexBytes = hexString.refine(
  (value) => value.length % 2 === 0,
  'Expected whole bytes (an even number of hex characters)',
);

/** Numeric id in a route segment, kept as the original string. */
export const numericIdString = z
  .string()
  .regex(/^[1-9]\d*$/, 'Expected a positive integer id');

/**
 * Query value that treats `''`, `'undefined'` and `'null'` as absent. Needed
 * where a client serialises missing params literally (the timeline request
 * builds its query with URLSearchParams, which writes `key=undefined`).
 */
export const lenientQuery = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (value) =>
      value === '' || value === 'undefined' || value === 'null'
        ? undefined
        : value,
    schema,
  );

/** String with at least one non-whitespace character; the value is kept as sent. */
export const nonBlankString = z
  .string()
  .refine((value) => value.trim().length > 0, 'Must not be blank');
