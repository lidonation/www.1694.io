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

// Prepared text is validated as metadata but pinned without reserialization.
// Legacy object callers (including vote rationales) keep their existing shape.
export const saveMetadataSchema = z
  .object({
    metadata: profileMetadataSchema.optional(),
    metadataText: z.string().max(PROFILE_LIMITS.metadataBytes).optional(),
  })
  .superRefine((input, ctx) => {
    if ((input.metadata === undefined) === (input.metadataText === undefined)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Send metadata or metadataText, not both',
        path: ['metadata'],
      });
      return;
    }
    if (input.metadataText !== undefined) {
      if (
        Buffer.byteLength(input.metadataText, 'utf8') >
        PROFILE_LIMITS.metadataBytes
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['metadataText'],
          message: 'Metadata file is too large',
        });
        return;
      }
      try {
        const result = profileMetadataSchema.safeParse(
          JSON.parse(input.metadataText),
        );
        if (!result.success)
          ctx.addIssue({
            code: 'custom',
            path: ['metadataText'],
            message: 'Invalid metadata document',
          });
      } catch {
        ctx.addIssue({
          code: 'custom',
          path: ['metadataText'],
          message: 'Invalid JSON',
        });
      }
    }
  })
  .transform(({ metadata, metadataText }) => ({
    metadata: metadataText ?? metadata ?? z.NEVER,
  }));

export type SaveMetadataInput = z.infer<typeof saveMetadataSchema>;
