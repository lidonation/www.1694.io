import type { TeamDraft, TeamRole } from './team-draft';

/** Internal, chain-resolved identity. Never accept this snapshot from a client. */
export interface CommitteeTeamIdentity {
  network: 'mainnet' | 'preprod' | 'preview';
  /** Canonical cold credential, including its key/script tag. */
  coldCredential: string;
}

export type CommitteeReadOnlyReason =
  'term-expired' | 'resigned' | 'removed' | 'no-hot-credential';

export type CommitteeVotingStatus =
  | { state: 'active' }
  | { state: 'read-only'; reason: CommitteeReadOnlyReason; since: string };

export interface CommitteeChainSnapshot extends CommitteeTeamIdentity {
  /** Canonical hot credential, including its key/script tag; null if absent. */
  hotCredential: string | null;
  /** Keys resolved from the current credential/script, not supplied by a member. */
  signerKeyHashes: readonly string[];
  status: CommitteeVotingStatus;
}

export interface CommitteeTeamMember {
  id: string;
  /** Explicit grants survive loss of a signing key. Signer is always derived. */
  roles: readonly Exclude<TeamRole, 'signer'>[];
  /** Previously verified proofs; reconciliation only removes obsolete keys. */
  provenSignerKeyHashes: readonly string[];
}

export interface CommitteeTeamState extends CommitteeTeamIdentity {
  hotCredential: string | null;
  members: readonly CommitteeTeamMember[];
  drafts: Readonly<Record<string, TeamDraft>>;
}

export interface CommitteeTeamReconciliation {
  team: CommitteeTeamState;
  status: CommitteeVotingStatus;
  discarded: readonly {
    txId: string;
    reason: 'hot-credential-changed' | CommitteeReadOnlyReason;
  }[];
  /** Current keys still needing a proof. This never grants membership. */
  unjoinedSignerKeyHashes: readonly string[];
}
