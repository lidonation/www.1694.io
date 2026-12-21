import type {
  GovernanceActionFrameRecord,
  GovernanceActionVote,
  GovernanceActionVotesPage,
} from '@/services/requests/governanceActions.contract';
import {
  actionBodies,
  parseActionVotesParams,
  writeActionVotesParams,
  type ActionVotesState,
} from './governanceActionParams';
import { headerDestinations } from '@/components/layout/header.types';

export type VoterBody = ActionVotesState['body'];
export type VoteCounts = GovernanceActionVotesPage['counts']['dreps'];

const recordBody = {
  dreps: 'drep',
  pools: 'spo',
  committee: 'committee',
} as const;

/**
 * The bodies that vote on an action, in DReps, pools, committee order.
 * DRep votes do not count in the bootstrap phase, so DReps get no tab there.
 */
export function actionVoterBodies(
  votes: GovernanceActionFrameRecord['votes'],
): VoterBody[] {
  return actionBodies.filter(
    (body) =>
      votes.votingBodies.includes(recordBody[body]) &&
      (body !== 'dreps' || votes.bootstrapPhase !== true),
  );
}

/** Votes cast: a committee member who did not vote has cast nothing. */
export function votesCast(counts: VoteCounts): number {
  return counts.yes + counts.no + counts.abstain;
}

/**
 * The votes page of an action, opened on one voting body. The action's default
 * body is left out of the query, as in the votes page's canonical address.
 */
export function actionVotesHref(
  id: string,
  body: VoterBody,
  defaultBody: VoterBody,
): string {
  const query = writeActionVotesParams(
    parseActionVotesParams({}, defaultBody).state,
    { body },
    defaultBody,
  ).toString();
  return `${headerDestinations.onChain}/${encodeURIComponent(id)}/votes${query ? `?${query}` : ''}`;
}

export type GovernanceActionVoters = {
  body: VoterBody;
  /** Null when the committee's membership for the action is not known. */
  cast: number | null;
  rows: GovernanceActionVote[];
};
/**
 * DRep votes that carry a rationale, in the order they were submitted.
 * `truncated` is true when more DRep votes exist than the read covers.
 */
export type RationaleVote = GovernanceActionVote & {
  rationale: NonNullable<GovernanceActionVote['rationale']>;
};
export type RationalesRead =
  | { kind: 'ok'; rows: RationaleVote[]; truncated: boolean }
  | { kind: 'unavailable' };
export type WhoVotedRead =
  | {
      kind: 'ok';
      bodies: GovernanceActionVoters[];
      /** Null or absent when DReps do not vote on the action. */
      rationales?: RationalesRead | null;
    }
  | { kind: 'unavailable' };
