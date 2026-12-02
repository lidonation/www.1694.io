import { z } from 'zod';
import axiosInstance from '../axiosInstance';
import { profileNoteCardSchema } from './getProfileNotes';

const GLOBAL_NOTES_PAGE_SIZE = 10;
const positivePage = z.int().positive().max(2147483647);
const reactionType = z.enum(['like', 'thumbsup', 'thumbsdown', 'rocket']);
const globalNotesResponse = z.object({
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
});
export type GlobalNotesResponse = z.infer<typeof globalNotesResponse>;

/** Restore pages 1..min(n,totalPages); each response remains at most ten summaries. */
export async function getGlobalNotes(
  page = 1,
  signal?: AbortSignal,
): Promise<GlobalNotesResponse> {
  const response = await axiosInstance.get('/notes/all', {
    params: { page: positivePage.parse(page) },
    signal,
  });
  return globalNotesResponse.parse(response.data);
}

/** Transitional cursor adapter for the legacy list; no full content or thread expansion. */
export const getNotes = async (currentNote?: number, request?: string) => {
  const response = await axiosInstance.get('/notes/all', {
    params: { currentNoteCursor: currentNote, request },
  });
  return globalNotesResponse.parse(response.data).notes.map((note) => ({
    note_id: note.id,
    note_title: note.title,
    note_content: note.excerpt,
    note_note_tag: note.tags.join(','),
    note_createdAt: note.publishedAt,
    note_editedAt: note.editedAt,
    responseCount: note.responseCount,
    reactions: reactionType.options.map((type) => ({
      type,
      count: note.reactions[type],
      mine: note.viewerReactions.includes(type),
    })),
  }));
};
