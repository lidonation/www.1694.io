import type { SurveyAssignment } from '../../action-surveys/shared/action-surveys.contract';

/** A vote or a signal, as proposal_votes stores a vote. */
export type Choice = 'yes' | 'no' | 'abstain';
export const CHOICES: readonly Choice[] = ['yes', 'no', 'abstain'];

/** Latest counted Stakeholder answers on the action's survey from the DRep's current delegators. */
export interface Signals {
  count: number;
  yes: number;
  no: number;
  abstain: number;
  /** The choice with the most signals; null with no signal or a tie at the top. */
  lead: Choice | null;
  /** Spec 20, rule F2: the lead is under 5 points of the signals counted (a tie is 0). */
  tooClose: boolean;
}

export interface DrepVote {
  choice: Choice;
  txHash: string;
  epoch: number | null;
  castAt: string | null;
}

/**
 * What the chain says about the DRep and this action. The browser adds Drafting
 * from the choice it keeps on the device (spec 20, decision 11).
 */
export type ChainStatus =
  | { kind: 'open' }
  | { kind: 'voted'; vote: Choice }
  | { kind: 'changed'; vote: Choice; lean: Choice };

export interface QueueAction {
  /** `<tx hash>#<index>` */
  action: string;
  title: string | null;
  type: string | null;
  submittedAt: string | null;
  expiryEpoch: number;
  closesAt: string | null;
  signals: Signals;
  vote: DrepVote | null;
  status: ChainStatus;
}

export interface DrepQueue {
  drep: {
    id: string;
    name: string | null;
    /** Unknown until the gateway serves a delegator count per DRep. */
    delegators: number | null;
    /** Voting power from the DRep's on-chain record; null when it cannot be read. */
    stakeLovelace: string | null;
  };
  epoch: number;
  /** Live actions, closing soonest first. */
  actions: QueueAction[];
}

export interface ActionReview extends QueueAction {
  survey:
    | (Pick<SurveyAssignment, 'txHash' | 'index' | 'source'> & {
        title: string | null;
        endEpoch: number;
      })
    | null;
  treasury: {
    withdrawalLovelace: string;
    /** Latest complete treasury epoch, so the share can be shown; null when none is indexed. */
    treasuryLovelace: string | null;
    treasuryEpoch: number | null;
  } | null;
}
