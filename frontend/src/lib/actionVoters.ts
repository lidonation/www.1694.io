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

/** How many of the largest DRep and pool voters the Who voted card lists. */
export const largestVotersShown = 5;
/** The API's page ceiling: enough for every seat of a committee. */
export const committeePageSize = 100;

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
export type WhoVotedRead =
  { kind: 'ok'; bodies: GovernanceActionVoters[] } | { kind: 'unavailable' };
