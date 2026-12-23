import type { GovernanceIdentity } from '../auth/governance-session.contract';

export type Choice = 'Yes' | 'No' | 'Abstain';
export type CountedAnswer = { choice: Choice; responseId: string };
export type Action = {
  id: string;
  /** Empty when the action has none; the notice then says so in the reader's language. */
  title: string;
  /** The public action type, such as `treasury-withdrawal`. */
  type: string;
  expiry: number;
};
/** A standalone CIP-179 poll, not linked to a governance action. */
export type Poll = {
  txHash: string;
  index: number;
  title: string;
  endEpoch: number | null;
};
type ActionEvent = { action: Action };
type Delegator = GovernanceIdentity & { role: 'delegator' };
type Drep = GovernanceIdentity & { role: 'drep' };
/** Movements of one direction; `lovelace` is null when any amount in it is unknown. */
export type DelegationTally = { count: number; lovelace: string | null };

// Trusted producers resolve ledger facts at the event's chain point, not at delivery time.
export type VotingCenterNoticeEvent = { at: Date; epoch?: number } & (
  | ({
      kind: 'GovActionIndexed';
      recipients: GovernanceIdentity[];
    } & ActionEvent)
  | ({ kind: 'SurveySettled'; recipients: GovernanceIdentity[] } & ActionEvent)
  | {
      kind: 'EpochStarted';
      epoch: number;
      actions: (ActionEvent & {
        participants: { recipient: GovernanceIdentity; completed: boolean }[];
      })[];
    }
  | {
      kind: 'PollPublished';
      poll: Poll;
      /** Only identities whose role the poll asks to answer. */
      recipients: GovernanceIdentity[];
    }
  | ({
      kind: 'ActionFinalDay';
      /** When voting on the action ends. */
      closesAt: Date;
      participants: { recipient: GovernanceIdentity; completed: boolean }[];
    } & ActionEvent)
  | ({
      kind: 'DRepVoteSeen';
      txId: string;
      slot: number;
      drepName: string;
      vote: Choice;
      rationale?: string;
      delegators: { recipient: Delegator; answer?: CountedAnswer }[];
    } & ActionEvent)
  | ({
      kind: 'DRepReplyPosted';
      replyId: string;
      drepId: string;
      drepName: string;
      text: string;
      delegators: { recipient: Delegator; answer: CountedAnswer }[];
    } & ActionEvent)
  | {
      kind: 'SponsoredTxConfirmed';
      wallet: GovernanceIdentity;
      count: number;
      feeLovelace?: string;
    }
  | ({
      kind: 'NoteHidden';
      noteId: string;
      decisionId: string;
      author: GovernanceIdentity;
    } & ActionEvent)
  | {
      kind: 'DelegationChanged';
      drep: Drep;
      /** The batch covers slots after `afterSlot` up to `throughSlot`; the pair identifies it on retry. */
      afterSlot: number;
      throughSlot: number;
      fromEpoch: number;
      toEpoch: number;
      joined: DelegationTally;
      left: DelegationTally;
    }
  | ({
      kind: 'ReportDecided';
      reportId: string;
      reporter: GovernanceIdentity;
      decision: 'keep' | 'hide';
    } & ActionEvent)
);

export type NoticeRollback =
  | { kind: 'VoteRolledBack'; txId: string; actionId: string }
  | { kind: 'ResponseRolledBack'; responseId: string };

export const noticeRecipient = ({ role, credential }: GovernanceIdentity) =>
  `voting-center:${role}:${credential}`;
