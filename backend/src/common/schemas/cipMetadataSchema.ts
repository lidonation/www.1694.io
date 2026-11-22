import { z } from 'zod';
import { MetadataStandard } from '../types';

/**
 * CIP-100 / CIP-119 DRep metadata shape, ported from the former Joi schema
 * with the same acceptance: every object is closed (unknown keys rejected)
 * except the free-form `@context.body` / `@context.authors` objects, plain
 * strings must be non-empty unless noted, and `null` is never accepted.
 */
type StandardSpecification = Record<MetadataStandard, z.ZodType>;

const CIP100_URL =
  'https://github.com/cardano-foundation/CIPs/blob/master/CIP-0100/README.md#';

const CIP119_URL =
  'https://github.com/cardano-foundation/CIPs/blob/master/CIP-0119/README.md#';

/** Joi.string(): any string except ''. */
const nonEmptyString = z.string().min(1);
/** Joi.string().allow(''): any string. */
const anyString = z.string();
/** Joi.object() without keys: any plain object (no arrays, no null). */
const anyObject = z.looseObject({});
/** Joi.array() without items: any array. */
const anyArray = z.array(z.unknown());

export const cip100MetadataSchema = z.strictObject({
  '@context': z
    .strictObject({
      '@language': nonEmptyString,
      CIP100: z.literal(CIP100_URL),
      CIP119: z.literal(CIP119_URL),
      hashAlgorithm: z.literal('CIP100:hashAlgorithm'),
      body: anyObject.optional(),
      authors: anyObject.optional(),
    })
    .optional(),
  authors: anyArray.optional(),
  hashAlgorithm: z.literal('blake2b-256'),
  body: z
    .strictObject({
      bio: anyString.optional(),
      givenName: anyString.optional(),
      email: anyString,
      references: anyArray.optional(),
    })
    .optional(),
});

export const cipStandardSchema: StandardSpecification = {
  [MetadataStandard.CIP100]: cip100MetadataSchema,
};
