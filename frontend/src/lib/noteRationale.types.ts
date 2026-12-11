export type NoteSharing = 'everyone' | 'delegators' | 'myself';
export interface RationaleNoteCard {
  id: number;
  title: string;
  createdAt: string;
  sharing: NoteSharing;
}
export interface RationaleNotesPage {
  notes: RationaleNoteCard[];
  nextCursor: string | null;
}

export interface RationaleNoteSource {
  id: number;
  title: string;
  sharing: NoteSharing;
  text: string;
  imagesRemoved: number;
}
