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
  /** Goes to an address, or asks the person first and answers false. */
  open: (href: string) => boolean;
  requestHandoff: (initialize: () => void, href: string) => void;
  /** Asks about unsaved work, then lets `prepare` reload the page when it is ready. */
  requestReload: (prepare: (reload: () => void) => void) => void;
  register: (guard: UnsavedChangesGuard) => () => void;
  markSaved: () => void;
}
