import type { ProfileDraftScope } from './profileDraft';

/** Every persisted receipt state; the runtime schema validates against this list. */
export const PROFILE_OPERATION_STATES = [
  'waiting',
  'declined',
  'failed',
  'blocked',
  'submitted',
  'timedOut',
  'confirmed',
  'published',
  'rejected',
  'expired',
] as const;

export type ProfileOperationState = (typeof PROFILE_OPERATION_STATES)[number];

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
