import type { ActionTurnout } from 'src/governance/action-turnout';
import type { EntityAttribution } from '../entity-registry/entity-attribution.contract';
import type { KindOfWork } from 'src/kinds-of-work/kinds-of-work';
import type { ActionTracking } from 'src/treasury-matches/action-tracking.reader';
import type { ProposalDetailInput } from 'src/actions-proposals/proposal-detail.contract';
import type {
  ProposalFigure,
  ProposalListRow,
} from 'src/actions-proposals/proposal-list.contract';
import type { publicDistribution } from 'src/treasury-contracts/action-distribution';
import type {
  GovernanceTally,
  VotingBody,
} from 'src/common/governance-tally.types';
import type { FundingGroup } from 'src/funding-groups/funding-groups.schema';
import type {
  GovernanceActionStatus,
  GovernanceActionType,
} from './governance-actions.schemas';
import type { GovernanceActionsPage } from './governance-actions.types';

export type GovernanceActionFreshness = Pick<
  GovernanceActionsPage,
  'updatedAt' | 'epoch' | 'chainEpoch' | 'stale'
>;

export interface EpochPoint {
  epoch: number | null;
  date: string | null;
}

export type AnchorCheck = 'match' | 'mismatch' | 'unreachable';
type Unpublished = { availability: 'not published'; reason: string };
type Figure =
  | Exclude<
      ProposalFigure,
      {
        availability:
          'not published' | 'not imported' | 'not awarded' | 'not applicable';
      }
    >
  | Unpublished;
type ReturnFigure =
  | Exclude<
      ProposalDetailInput['returned'],
      { availability: 'not published' | 'not imported' }
    >
  | Unpublished;

type OriginCycle = {
  group: Pick<FundingGroup, 'slug' | 'name' | 'fundingModel'> & {
    logo: Pick<FundingGroup['logo'], 'light' | 'dark' | 'icon'>;
  };
  cycle: { slug: string; label: string };
};
type ProposalSummary = Pick<ProposalListRow, 'id' | 'title' | 'kind'> & {
  awarded: Figure;
};

export interface ActionOrigin {
  kind: 'linked' | 'none';
  proposals: Array<
    OriginCycle &
      ProposalSummary & {
        decision: {
          mechanism: FundingGroup['mechanism'];
          finalTally: {
            yesSharePercent: string | null;
            noSharePercent: string | null;
            capturedAt: string;
          } | null;
          reportedPoll: ProposalListRow['poll'];
        };
      }
  >;
  mandates: Array<
    OriginCycle & {
      /** Null means no published proposal list was available; 0 means an observed empty list of awards. */
      fundedProposalCount: number | null;
      fundedProposals: ProposalSummary[];
    }
  >;
}

export interface ActionWithdrawal {
  address: string;
  amountLovelace: string;
  isScript: boolean;
}

export interface ActionTreasury {
  /** What the request asks money for; null until a person has confirmed it (#941). A funded project has its own. */
  kindOfWork: KindOfWork | null;
  withdrawals: ActionWithdrawal[];
  withdrawalsAvailability: 'measured' | 'not published';
  awarded: { availability: 'measured'; amountLovelace: string } | Unpublished;
  /** Null until the action is enacted: nothing has been withdrawn to distribute or return. */
  distributed: Figure | null;
  returned: ReturnFigure | null;
  distribution:
    | (ReturnType<typeof publicDistribution> & { noMatchedContract: Figure })
    | null;
  /** The vendor projects, contract or wallet this withdrawal paid. Null before enactment and off Mainnet. */
  tracking: ActionTracking | null;
  /** Null off Mainnet, before enactment, or outside a curated limit period. */
  netChangeLimit: {
    amountLovelace: string;
    firstEpoch: number;
    lastEpoch: number;
    url: string;
    /** This action's withdrawal as a share of the limit, to one decimal place. */
    sharePercent: number;
  } | null;
}

export type ActionForceState =
  'in_force' | 'partially_in_force' | 'not_in_force';

interface ActionLink {
  id: string;
  title: string | null;
}

/** Whether an enacted action still applies, and the actions that changed that. */
export interface ActionForce {
  state: ActionForceState;
  /** Later actions that took over all or part of this one, oldest first. */
  replacedBy: ActionLink[];
  /** Earlier actions of which this one took over the rest, or only a part. */
  replaces: Array<ActionLink & { effect: 'repeals' | 'amends' }>;
}

export interface GovernanceActionRecord extends GovernanceActionFreshness {
  /** Canonical CIP-129 ID for every accepted locator form. */
  id: string;
  title: string | null;
  type: GovernanceActionType | null;
  status: GovernanceActionStatus;
  isMandate: boolean;
  isNetChangeLimit?: boolean;
  submissionEpoch: number | null;
  expirationEpoch: number | null;
  submissionDate: string | null;
  lifecycle: {
    submission: EpochPoint;
    votingCloses: EpochPoint | null;
    ratification: EpochPoint | null;
    enactment: EpochPoint | null;
    expiry: EpochPoint | null;
    drop: EpochPoint | null;
    votingDeadline: (EpochPoint & { epochsLeft: number | null }) | null;
    expectedEnactment: EpochPoint | null;
  };
  /** Null until enacted, for a treasury withdrawal, and when we cannot say. */
  force: ActionForce | null;
  turnout?: ActionTurnout;
  votes: GovernanceTally & {
    cast: Array<{
      body: VotingBody;
      yes: number;
      /** Explicit No ballots, excluding non-voters and defaults. */
      no: number;
      abstain: number;
      /** Committee seats with no ballot, or null if no reliable count is available. */
      didNotVote: number | null;
      /** Exact evaluation-epoch stake. Null without a snapshot or for committee seats. */
      yesStakeLovelace: string | null;
      noStakeLovelace: string | null;
      abstainStakeLovelace: string | null;
      didNotVoteStakeLovelace: string | null;
      /** Committee only: who held a seat and cast no ballot (names, else cold credential). */
      didNotVoteMembers?: string[] | null;
    }>;
  };
  treasury: ActionTreasury | null;
  origin: ActionOrigin;
  anchor: {
    url: string | null;
    hash: string | null;
    state: AnchorCheck | null;
    abstract: string | null;
    motivation: string | null;
    rationale: string | null;
  };
  identity: {
    txHash: string;
    certIndex: number;
    depositLovelace: string | null;
    /** A lifecycle-derived expectation, not proof of a credit to the return address. */
    depositState: 'held' | 'released' | 'unknown';
    depositReturnAddress: string | null;
    entity:
      | (EntityAttribution & {
          /** Catalyst Explorer group slug, so clients only ask for proposals that exist. */
          catalystGroup: string | null;
          /** Whether Project Catalyst proposals are linked, by group or one by one. */
          hasCatalystProposals: boolean;
        })
      | null;
  };
}
