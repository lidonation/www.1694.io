import { z } from 'zod';
import { profileNoteCardSchema } from './getProfileNotes';

export const GLOBAL_NOTES_PAGE_SIZE = 10;
export const positivePage = z.int().positive().max(2147483647);
export const reactionType = z.enum([
  'like',
  'thumbsup',
  'thumbsdown',
  'rocket',
]);
export const globalNotesResponse = z.object({
  notes: z
    .array(
      profileNoteCardSchema.extend({
        updatedAt: z.iso.datetime(),
        publishedAt: z.iso.datetime(),
        author: z.object({
          drepId: z.int().positive(),
          voterId: z.string().nullable(),
          displayName: z.string(),
          imageUrl: z.string().nullable(),
        }),
        viewerReactions: z.array(reactionType).max(4),
      }),
    )
    .max(GLOBAL_NOTES_PAGE_SIZE),
  total: z.int().nonnegative(),
  page: positivePage.nullable(),
  pageSize: z.literal(GLOBAL_NOTES_PAGE_SIZE),
  totalPages: z.int().nonnegative(),
  hasMore: z.boolean(),
  nextCursor: z
    .string()
    .regex(/^[1-9]\d{0,9}$/)
    .nullable(),
  delegationCheckFailed: z.boolean(),
  readerScope: z.string().regex(/^[a-f0-9]{64}$/),
});
export type GlobalNotesResponse = z.infer<typeof globalNotesResponse>;

/** A page whose every author has the canonical DRep ID used for profile links. */
export type ReadableGlobalNotes = Omit<GlobalNotesResponse, 'notes'> & {
  notes: (GlobalNotesResponse['notes'][number] & {
    author: { voterId: string };
  })[];
};

export type GlobalNotesList = ReadableGlobalNotes & { loadedPages: number };
