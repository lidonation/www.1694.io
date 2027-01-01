/** The Home floor is independent of the per-DRep stake-change thresholds. */
export const HOME_DELEGATION_MIN_ADA = 500;
export const ACTIVITY_LIMIT = 100;
export const TIMELINE_NOTE_PREVIEW_LENGTH = 280;
export const ACTIVITY_CACHE_MS = 15_000;
export const ACTIVITY_CACHE_ENTRIES = 64;
/** Closed-epoch totals only change through backfill. */
export const ACTIVITY_EPOCH_CACHE_MS = 60_000;
export const ACTIVITY_EPOCH_CACHE_ENTRIES = 256;

export const ACTIVITY_KINDS = [
  'vote',
  'note',
  'delegation',
  'delegation_group',
  'poll_published',
  'poll_response',
  'treasury_donation',
  'budget_ballot_vote',
  'treasury_movement',
  'treasury_before_governance',
] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];
/** Feed chips: votes on actions, delegations, notes, polls, Ekklesia budget ballots. */
export const ACTIVITY_CATEGORIES = ['va', 'd', 'n', 'p', 'b'] as const;
/** Ekklesia ballot entries one feed read accepts; one per DRep per frozen ballot. */
export const ACTIVITY_BALLOT_MAX = 10_000;
/** One DRep's part in one frozen Ekklesia budget ballot. */
export interface ActivityBallot {
  id: string;
  title: string;
  href: string;
  voted: number;
  total: number;
}
/** What the feed shows of the tracked treasury contracts (docs/specs/864-treasury-tracking.md). */
export const ACTIVITY_TREASURY_EVENTS = [
  'paid',
  'paused',
  'resumed',
  'returned',
  'sent_out',
] as const;
export type ActivityTreasuryEvent = (typeof ACTIVITY_TREASURY_EVENTS)[number];
/** Everything of one kind that one transaction did with treasury money. */
export interface ActivityTreasury {
  event: ActivityTreasuryEvent;
  txHash: string;
  /** Decimal amounts by asset name. Null while they cannot be shown; `unavailable` says why. */
  amounts: { asset: string; amount: string }[] | null;
  /** Tokens we cannot name, whose amounts are not shown. */
  unknownTokens?: number;
  unavailable?: 'unbalanced' | 'not-read';
  /** Milestones paid by a payout. */
  milestones?: number;
  /** The projects, or the contracts for money that no project had. */
  sources: {
    name: string | null;
    /** Governance actions a person confirmed for it, as `txhash#index`. */
    actions: string[];
  }[];
}
/** What the feed shows of the time before governance (docs/specs/922-treasury-before-governance.md). */
export type ActivityBeforeGovernance =
  | {
      event: 'transfer';
      /** The ID of the entry, which is also that of the withdrawal's page. */
      id: string;
      epoch: number;
      lovelace: string;
      /** Null until somebody has confirmed it. */
      purpose: string | null;
      transactions: string[];
    }
  | { event: 'certificates_ended' };
export interface PollReference {
  txHash: string;
  index: number;
  title: string;
}
export interface ActivityPosition {
  time: string;
  kind: ActivityKind;
  id: string;
}
export interface ActivityAction {
  id: string;
  title: string | null;
  type: string | null;
  status?: string;
}
export interface ActivityRationale {
  url: string;
  hash: string | null;
}
export interface ActivityItem extends ActivityPosition {
  cursor: string;
  timestamp: string;
  epoch: number | null;
  drep: { id: string; name: string | null } | null;
  vote?: 'yes' | 'no' | 'abstain';
  action?: ActivityAction;
  poll?: PollReference;
  ballot?: ActivityBallot;
  treasury?: ActivityTreasury;
  beforeGovernance?: ActivityBeforeGovernance;
  rationale?: ActivityRationale | null;
  /** The same bounded, tag-stripped preview as the DRep Timeline. */
  preview?: string;
  title?: string;
  amountAda?: string | null;
  donationLovelace?: string;
  stakeAddress?: string;
  count?: number;
  day?: string;
  drepCount?: number;
}
export interface ActivityEpoch {
  epoch: number;
  start: string;
  end: string;
  count: number;
}
export interface ActivityGroupPage {
  items: ActivityItem[];
  nextCursor: string | null;
}
export interface ActivityFigures {
  epoch: number;
  sourceUpdatedAt: string | null;
  /** Every vote cast in the epoch; choices are null when the source does not count them. */
  votes: {
    total: number;
    yes: number | null;
    no: number | null;
    abstain: number | null;
  };
  /** DReps and lovelace are null until the gateway serves them. */
  delegations: { count: number; dreps: number | null; lovelace: string | null };
  notes: { count: number; dreps: number };
}
export interface ActivityPage {
  figures?: ActivityFigures;
  epochs?: ActivityEpoch[];
  /** Unknown when the chain provider is unavailable; never inferred from event dates. */
  chainEpoch?: number | null;
  items: ActivityItem[];
  nextCursor: string | null;
  prevCursor: string | null;
  relocated: boolean;
  /** Counts feed rows, not individual members of delegation groups. */
  count: number;
  /** Existing groups changed since the head watermark; not new rows. */
  updatedGroups: ActivityItem[];
  headCursor: string | null;
  /** Sources the gateway could not read for this page; their events are missing, not absent. */
  unavailable?: 'delegations'[];
}
