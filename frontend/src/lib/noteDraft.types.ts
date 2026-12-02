import type { NoteComposerValues } from './noteComposer.types';
import type { ProfileDraftScope } from './profileDraft';

export type NoteDraftScope = Omit<ProfileDraftScope, 'noteDraftId'> & {
  noteId: string;
};
/** baseVersion: the published note version an Edit draft was started from. */
export type NoteDraft = {
  values: NoteComposerValues;
  savedAt: number;
  baseVersion: number | null;
};
export type NoteDraftState = 'none' | 'saving' | 'saved' | 'failed';
export type NoteLeaveDetails = {
  edit: boolean;
  saved: boolean;
  copy: () => string;
};
