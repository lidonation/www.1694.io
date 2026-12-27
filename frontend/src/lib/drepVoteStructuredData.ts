import type { DRepGovActionVote } from '../../types/drep-votes';
import type { VotesOpening } from '../../types/votes-tab';
import { drepNodeId } from './drepStructuredData';
import { votesRequest } from './drepVotes';
import { governanceActionNodeId } from './governanceActionStructuredData';
import { drepVoteReference } from './governanceReference';
import { profileLookupId } from './profileRoute';
import { profileTabPath } from './profileTabs';
import { publicOrigin } from './publicMetadata';
import type { GraphNode } from './webpageStructuredData';

const defaultRequest = votesRequest({ page: 1, filters: {} });

/**
 * The rows the Votes tab may describe. Every filter and page shares one
 * canonical address, so only its default first page has any.
 */
export const canonicalVotes = ({
  request,
  page,
}: VotesOpening): readonly DRepGovActionVote[] =>
  request === defaultRequest ? (page?.data ?? []) : [];

/** The votes a DRep cast, in the order shown. A row without a vote is left out. */
export function drepVoteActions(
  view: string,
  rows: readonly DRepGovActionVote[],
): GraphNode[] {
  const agent = drepNodeId(view);
  const drepId = profileLookupId(view);
  if (!agent || !drepId) return [];
  const votesTab = `${publicOrigin()}${profileTabPath(drepId, 'votes')}`;
  return rows.flatMap((row) => {
    // The same reading of the row as its card.
    const { id, vote, votedAt } = drepVoteReference(row);
    const object = governanceActionNodeId(id);
    if (vote === 'notVoted' || !object) return [];
    return {
      '@type': 'VoteAction',
      // A DRep has one vote on an action; a new one replaces it.
      '@id': `${votesTab}#vote-${id}`,
      agent: { '@id': agent },
      object: { '@id': object },
      actionOption: row.vote,
      endTime: votedAt,
    };
  });
}
