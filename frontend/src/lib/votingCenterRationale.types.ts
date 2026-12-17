import type { ChecklistDraft } from './votingCenter/constitutionChecklist.types';

export const RATIONALE_CHARACTER_LIMIT = 10_000;

export type RationaleScope = {
  credential: string;
  actionRef: string;
  network: number;
  role?: 'committee';
};

export type RationaleDraft = {
  text: string;
  privateSource: boolean;
  checklist?: ChecklistDraft;
  publication: { url: string; hash: string } | null;
  /** Typed here but not yet confirmed on the ballot: wins over the server copy on reopen. */
  unsynced?: boolean;
};
