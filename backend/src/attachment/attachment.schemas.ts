import { z } from 'zod';
import { routeId } from 'src/common/validation';

/**
 * Multipart text fields of POST /attachments/add. The note editor uploads
 * before the note exists and sends `parentId` as the string "null", which
 * (like an absent or empty value) means "no parent yet". Unknown fields are
 * stripped.
 */
export const addAttachmentSchema = z.object({
  parentId: z
    .string()
    .regex(/^(\d+|null|undefined|)$/, 'Expected an integer id or "null"')
    .optional()
    .transform((value) =>
      value && /^\d+$/.test(value) ? Number(value) : undefined,
    )
    .pipe(z.number().int().nonnegative().max(2147483647).optional()),
  parentEntity: z.enum(['drep', 'note', 'comment']).optional(),
});
export type AddAttachmentInput = z.output<typeof addAttachmentSchema>;

/** `:attachmentName` and `:ipfsHash` route segments. */
export const attachmentNameParam = routeId;
