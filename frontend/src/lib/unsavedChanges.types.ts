export type UnsavedWork = 'note' | 'profile';

export interface UnsavedChangesOptions {
  dirty: boolean;
  work?: UnsavedWork;
  allowNavigation?: (destination: URL) => boolean;
}

export interface UnsavedChangesGuard {
  blocks: (destination?: URL) => boolean;
  work: () => UnsavedWork;
  markSaved: () => void;
}

export interface UnsavedChangesRegistry {
  requestHandoff: (initialize: () => void, href: string) => void;
  register: (guard: UnsavedChangesGuard) => () => void;
  markSaved: () => void;
}
