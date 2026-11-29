import type { ProfileDraftScope } from './profileDraft';

export type ProfileOperationState =
  | 'waiting'
  | 'declined'
  | 'failed'
  | 'blocked'
  | 'submitted'
  | 'timedOut'
  | 'confirmed'
  | 'published'
  | 'rejected'
  | 'expired';

export type ProfileOperation = ProfileDraftScope & {
  version: 1;
  id: string;
  url: string;
  metadataHash: string;
  draftSavedAt: number;
  draftRevision?: string;
  startedAt: number;
  updatedAt: number;
  state: ProfileOperationState;
  txHash?: string;
};

export type ProfileOperationEvent =
  | { state: 'submitted'; txHash: string }
  | {
      state:
        | 'declined'
        | 'failed'
        | 'blocked'
        | 'timedOut'
        | 'confirmed'
        | 'published';
    }
  | { state: 'rejected' | 'expired'; verified: true };
