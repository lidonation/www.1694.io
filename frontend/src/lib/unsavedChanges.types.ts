import type { NoteLeaveDetails } from './noteDraft.types';
export type UnsavedWork = 'note' | 'profile';

export interface UnsavedChangesOptions {
  dirty: boolean;
  noteDraft?: () => NoteLeaveDetails | undefined;
  work?: UnsavedWork;
  allowNavigation?: (destination: URL) => boolean;
}

export interface UnsavedChangesGuard {
  blocks: (destination?: URL) => boolean;
  noteDraft?: () => NoteLeaveDetails | undefined;
  work: () => UnsavedWork;
  markSaved: () => void;
}

export interface UnsavedChangesRegistry {
  requestHandoff: (initialize: () => void, href: string) => void;
  register: (guard: UnsavedChangesGuard) => () => void;
  markSaved: () => void;
}
