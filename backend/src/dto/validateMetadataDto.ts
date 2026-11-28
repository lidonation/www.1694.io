import { z } from 'zod';
import { profileMetadataSchema } from '../common/profile-metadata';
import { PROFILE_LIMITS } from '../common/profile-limits';
import { MetadataStandard } from '../common/types';

/**
 * Body of POST /dreps/metadata/validate. The URL is not format-checked here:
 * URL policy and fetch failures are named validation outcomes,
 * not request-schema failures. The authenticated handler enforces URL safety.
 */
export const validateMetadataSchema = z.object({
  hash: z.string().min(1),
  url: z
    .string()
    .min(1)
    .refine(
      (url) => Buffer.byteLength(url, 'utf8') <= PROFILE_LIMITS.anchorUrlBytes,
      `Must be at most ${PROFILE_LIMITS.anchorUrlBytes} UTF-8 bytes`,
    ),
  // CIP119 is listed because the frontend's MetadataStandard type has it;
  // the handler does not branch on the standard today.
  standard: z.enum([...Object.values(MetadataStandard), 'CIP119']).nullish(),
  noStandard: z.boolean().optional(),
});

export type ValidateMetadataDTO = z.infer<typeof validateMetadataSchema>;

/**
 * Body of POST /dreps/metadata/save: `{ metadata: <JSON-LD document> }`.
 * The document itself is kept as sent (it is hashed and pinned verbatim).
 */
export const saveMetadataSchema = z.object({
  metadata: profileMetadataSchema,
});

export type SaveMetadataInput = z.infer<typeof saveMetadataSchema>;
