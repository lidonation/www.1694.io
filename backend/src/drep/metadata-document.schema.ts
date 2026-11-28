import { z } from 'zod';

const text = z.union([z.string(), z.object({ '@value': z.string() })]);
// Transport validation accepts CIP-100 rationale and CIP-119 profile bodies,
// including extension fields. Profile field limits are owned by #302.
// Contexts are inspected as data only; they are never fetched or expanded.
export const hostedMetadataSchema = z.object({
  hashAlgorithm: z.union([
    z.literal('blake2b-256'),
    z.object({ '@value': z.literal('blake2b-256') }),
  ]),
  body: z.looseObject({
    givenName: text.optional(),
    objectives: text.optional(),
    motivations: text.optional(),
    qualifications: text.optional(),
    bio: text.optional(),
    email: text.optional(),
    references: z
      .union([z.array(z.unknown()), z.object({ '@value': z.string() })])
      .optional(),
  }),
  '@context': z
    .union([
      z.string(),
      z.record(z.string(), z.unknown()),
      z.array(z.unknown()),
    ])
    .optional(),
  authors: z.array(z.unknown()).optional(),
});
