import type { NoteAuthor } from './note-access.types';
import type {
  ProfileNoteCard,
  NoteReactionCounts,
} from './profile-notes.contract';

/** Canonical profile identity; presentation metadata never grants access. */
export interface GlobalNoteAuthor extends NoteAuthor {
  displayName: string;
  imageUrl: string | null;
}

export interface GlobalNoteSummary extends ProfileNoteCard {
  author: GlobalNoteAuthor;
  publishedAt: string;
  viewerReactions: (keyof NoteReactionCounts)[];
}

export const GLOBAL_NOTES_PAGE_SIZE = 10;

export interface GlobalNotesPage {
  notes: GlobalNoteSummary[];
  total: number;
  page: number | null;
  pageSize: typeof GLOBAL_NOTES_PAGE_SIZE;
  totalPages: number;
  hasMore: boolean;
  nextCursor: string | null;
}

export interface GlobalNotesResponse extends GlobalNotesPage {
  readerScope: string;
  delegationCheckFailed: boolean;
}
