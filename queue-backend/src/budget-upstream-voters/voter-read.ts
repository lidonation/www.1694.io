import { bech32 } from 'bech32';
import type { z } from 'zod';
import type { EkklesiaClient } from '../budget-upstream/ekklesia.client';
import { voterBallotSchema } from '../budget-upstream/upstream.schemas';

type Summary = Awaited<
  ReturnType<EkklesiaClient['listVoters']>
>['data'][number];
type Detail = Awaited<ReturnType<EkklesiaClient['getVoter']>>['data'];
type Label = z.infer<
  typeof voterBallotSchema
>['proposals'][number]['vote'][number];
type Option = { id: number | 'abstain'; label: Label };
export type BallotProposalOptions = {
  voteType: string;
  voteOptions: { id: number | string; label: string }[];
};
export type VoterVotes = {
  drepId: string;
  power?: string;
  votes: { proposalId: string; options: Option[] }[];
};

// Keep this key compatible with backend/src/actions-proposals/budget-identity.ts.
// The two services build from separate Docker contexts.
function budgetDrepKey(id: string) {
  let hex = id;
  if (!/^[a-f0-9]{56,58}$/i.test(id)) {
    try {
      hex = Buffer.from(
        bech32.fromWords(bech32.decode(id, 128).words),
      ).toString('hex');
    } catch {
      return `id:${id}`;
    }
  }
  return hex.length >= 56 ? `hex:${hex.slice(-56).toLowerCase()}` : `id:${id}`;
}

export function selectVoters(
  voters: Summary[],
  start: number,
  previous: number,
  full: boolean,
  until = Infinity,
) {
  const selected = new Map<string, { id: string; at: number }>();
  for (const { userId, lastVoteAt } of voters) {
    const at = lastVoteAt ? Date.parse(lastVoteAt) : -Infinity;
    if (!full && (at <= Math.max(start, previous) || at > until)) continue;
    const key = budgetDrepKey(userId);
    const prior = selected.get(key);
    if (!prior || at > prior.at || (at === prior.at && userId < prior.id)) {
      selected.set(key, { id: userId, at });
    }
  }
  return [...selected.values()].map(({ id }) => id);
}

export function projectVoter(
  detail: Detail,
  requestedId: string,
  ballotId: string,
  proposals: ReadonlyMap<string, BallotProposalOptions | null>,
): VoterVotes {
  const drepId = budgetDrepKey(requestedId);
  if (budgetDrepKey(detail.userId) !== drepId)
    throw new Error('Voter detail identity does not match the request');
  const ballots = detail.votes.filter(({ _id }) => _id === ballotId);
  if (ballots.length > 1) throw new Error('Duplicate voter ballot');
  if (!ballots.length) return { drepId, votes: [] };
  const { votingPower, proposals: choices } = voterBallotSchema.parse(
    ballots[0],
  );
  const seen = new Set<string>();
  const votes: VoterVotes['votes'] = [];
  for (const { proposalId, vote } of choices) {
    if (seen.has(proposalId)) throw new Error('Duplicate voter proposal');
    seen.add(proposalId);
    const proposal = proposals.get(proposalId);
    if (proposal === undefined)
      throw new Error('Voter detail references an unknown proposal');
    if (proposal === null) continue; // Known but unpublished; do not retain its vote.
    if (new Set(vote).size !== vote.length)
      throw new Error('Duplicate voter option');
    const options = vote.map((label): Option => {
      if (label === 'Abstain' && proposal.voteType === 'choice')
        return { id: 'abstain', label };
      const id = proposal.voteOptions.find(
        (option) => option.label === label,
      )?.id;
      if (id !== 1 && id !== -1 && id !== 2 && id !== 'abstain')
        throw new Error('Voter option is not declared on the proposal');
      return { id, label };
    });
    if (options.length) votes.push({ proposalId, options });
  }
  return { drepId, power: BigInt(votingPower).toString(), votes };
}
