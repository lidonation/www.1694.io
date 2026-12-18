import type { SessionInfo } from '../../types/auth';
import type {
  NoteReactionKind,
  NoteResponse,
} from '@/services/requests/noteInteractions.contract';

let generation = 0;
let active: SessionInfo | null = null;
const listeners = new Set<() => void>();

export function startSession(session: SessionInfo) {
  active = session;
  return ++generation;
}
export function clearSession() {
  active = null;
  ++generation;
}
export function sessionGeneration() {
  return active ? generation : null;
}
export function endSession(expected: number | null) {
  if (expected === null || expected !== sessionGeneration()) return;
  clearSession();
  for (const listener of listeners) listener();
}
export function onSessionEnded(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export type SignInIntent =
  | { kind: 'delegate'; drepId: string; isRetired?: boolean }
  | { kind: 'claim' | 'link-drep'; drepId: string }
  | { kind: 'write-note' }
  | { kind: 'name-donation'; reference: string }
  | {
      kind: 'note-reaction';
      noteId: number;
      parentId: number;
      parentEntity: NoteResponse['parentEntity'];
      reaction: NoteReactionKind;
    };
