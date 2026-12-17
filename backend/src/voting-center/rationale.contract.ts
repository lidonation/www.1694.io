import { z } from 'zod';
import { voteRationaleSchema } from '../common/profile-metadata';

// A JSON-escaped 10,000-character comment plus the shared CIP-100 context.
const maxCharacters = 10_000;
const maxFileBytes = 64 * 1024;
export const rationalePublication = z.strictObject({
  credential: z.string().min(1).max(128),
  role: z.enum(['drep', 'committee']).optional(),
  metadataText: z
    .string()
    .max(maxFileBytes)
    .refine((text) => {
      if (Buffer.byteLength(text, 'utf8') > maxFileBytes) return false;
      try {
        const document: unknown = JSON.parse(text);
        const parsed = voteRationaleSchema.safeParse(document);
        return (
          parsed.success &&
          typeof parsed.data.body.comment === 'string' &&
          parsed.data.body.comment.length <= maxCharacters &&
          Boolean(parsed.data.body.comment.trim())
        );
      } catch {
        return false;
      }
    }, `Expected a non-empty CIP-100 rationale of at most ${maxCharacters} characters`),
});
export type RationalePublication = z.infer<typeof rationalePublication>;
