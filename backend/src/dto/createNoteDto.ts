import { z } from 'zod';

export const NOTE_VISIBILITIES = ['everyone', 'delegators', 'myself'] as const;
const tagSchema = z
  .string()
  .transform((value) => value.trim().replace(/\s+/gu, ' '))
  .pipe(
    z
      .string()
      .min(1)
      .max(64)
      .refine((value) => !value.includes(','), 'Tags cannot contain commas'),
  );
const editable = {
  title: z.string().trim().min(3).max(255),
  content: z.string().min(10).max(50000),
  tag: z
    .array(tagSchema)
    .max(20)
    .transform((tags) =>
      tags.filter(
        (tag, index) =>
          tags.findIndex(
            (other) => other.toLowerCase() === tag.toLowerCase(),
          ) === index,
      ),
    )
    .optional(),
  visibility: z.enum(NOTE_VISIBILITIES),
  links: z
    .array(
      z.object({
        text: z.string().trim().min(1).max(255),
        url: z.url({ protocol: /^https$/ }).max(2048),
      }),
    )
    .max(20)
    .optional(),
  attachments: z
    .array(z.number().int().positive().max(2147483647))
    .max(20)
    .optional(),
};
// Unknown fields (including legacy client identity) never reach persistence.
export const createNoteSchema = z.object({
  ...editable,
  idempotencyKey: z.string().min(8).max(128),
  profile: z.string().min(1).max(120).optional(),
});
export const updateNoteSchema = z
  .object(editable)
  .partial()
  .extend({ version: z.number().int().positive().max(2147483647) });
export type createNoteDto = z.infer<typeof createNoteSchema>;
export type UpdateNoteDto = z.infer<typeof updateNoteSchema>;
