import { z } from 'zod';
import { numericIdString } from 'src/common/validation';

/** Route/query ID that fits a PostgreSQL `integer` column (DRep and note IDs). */
export const int4IdString = numericIdString.refine(
  (value) => Number(value) <= 2147483647,
  'ID is too large',
);

const noteSharingSchema = z.enum(['everyone', 'delegators', 'myself']);
export type NoteSharing = z.infer<typeof noteSharingSchema>;

export const profileNotesQuerySchema = z.object({
  cursor: int4IdString.optional(),
  ownerOnly: z.enum(['true', 'false']).optional(),
  sharing: z.preprocess((value) => {
    if (value === '') return [];
    return typeof value === 'string' ? [value] : value;
  }, z.array(noteSharingSchema).max(3).optional()),
});
export type ProfileNotesQuery = z.output<typeof profileNotesQuerySchema>;
export type NoteReactionCounts = Record<
  'like' | 'thumbsup' | 'thumbsdown' | 'rocket',
  number
>;
export interface ProfileNoteCard {
  id: number;
  title: string;
  excerpt: string;
  createdAt: string;
  updatedAt: string;
  editedAt: string | null;
  sharing: NoteSharing;
  tags: string[];
  fileCount: number;
  linkCount: number;
  reactions: NoteReactionCounts;
  responseCount: number;
}
export interface ProfileNotesPage {
  notes: ProfileNoteCard[];
  total: number;
  filteredTotal: number;
  nextCursor: string | null;
  sharingCounts: Record<NoteSharing, number> | null;
  numbers: {
    total: number;
    months: { month: string; count: number }[];
    reactions: NoteReactionCounts;
    reactionCount: number;
    responseCount: number;
    averageResponses: number;
    notesWithResponses: number;
    tags: { tag: string; count: number }[];
  };
}
export interface ProfileNotesResponse extends ProfileNotesPage {
  reader: 'anonymous' | 'non-delegator' | 'delegator' | 'owner' | 'unchecked';
  delegationCheckFailed: boolean;
  updatedAt: string | null;
  epoch: number | null;
  chainEpoch: number | null;
}
