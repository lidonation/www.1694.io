import type { LinkId } from '@/lib/external/types';
import type {
  GovernanceActionStatus,
  GovernanceActionType,
  VoteAnchor,
} from '../../types/drep-votes';

export type ReferenceVote =
  | 'yes'
  | 'no'
  | 'abstain'
  | 'countedAbstain'
  | 'countedYes'
  | 'countedNo'
  | 'notVoted';
export type ReferenceType = GovernanceActionType | 'unknown';
export type ReferenceStatus = GovernanceActionStatus;

/** What a governance reference card needs to know about one action and one vote on it. */
export interface GovernanceReference {
  /** Canonical ID: displayed shortened, copied whole. */
  id: string;
  /** What the link builder is asked about. */
  link: LinkId;
  /** False when the vote names an action the source does not have. */
  found: boolean;
  vote: ReferenceVote;
  type: ReferenceType;
  status: ReferenceStatus;
  openUntilEpoch: number | null;
  /** Null when the action's metadata could not be read. */
  title: string | null;
  votedAt: string | null;
  votedEpoch: number | null;
  voteTxHash: string | null;
  rationale: VoteAnchor | null;
}

/** The loose shape shared by timeline and Impact vote rows. */
export interface TimelineVoteSource {
  gov_action_proposal_id?: string | null;
  gov_action_proposal_index?: string | number | null;
  proposal_tx_hash?: string | null;
  vote?: string | null;
  view?: string | null;
  time_voted?: string | null;
  voting_epoch?: number | null;
  epoch_no?: number | null;
  epochNo?: number | null;
  vote_tx_hash?: string | null;
  txHash?: string | null;
  tx_hash?: string | null;
  type?: string | null;
  governance_type?: string | null;
  description?: { tag?: string | null } | null;
  expiration_epoch?: number | null;
  ratified_epoch?: number | null;
  enacted_epoch?: number | null;
  dropped_epoch?: number | null;
  expired_epoch?: number | null;
  metadata?: unknown;
  rationale?: VoteAnchor | null;
  proposal?: {
    title?: string | null;
    type?: string | null;
    txHash?: string | null;
  } | null;
}
