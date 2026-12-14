import { bech32 } from 'bech32';
import type {
  DRepGovActionsVotes,
  DRepGovActionVote,
} from '../../../types/drep-votes';
export const VOTES_DREP =
  'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
export const voteActionId = (index: number) =>
  bech32.encode(
    'gov_action',
    bech32.toWords([...Array(32).fill(0xab), index]),
    120,
  );
export function votesRow(index: number): DRepGovActionVote {
  const status = (['voting_open', 'expired', 'unknown'] as const)[index % 3];
  return {
    tx_hash: 'cd'.repeat(32),
    proposal_tx_hash: 'ab'.repeat(32),
    gov_action_proposal_index: index,
    proposal_id: voteActionId(index),
    gov_action_proposal_id: voteActionId(index),
    gov_action_hash: null,
    vote_tx_hash: index % 2 === 0 ? null : 'cd'.repeat(32),
    vote: index % 2 === 0 ? 'Did not vote' : 'Yes',
    time_voted: index % 2 === 0 ? null : '2026-11-01T10:00:00Z',
    epoch_no: index % 2 === 0 ? null : 590,
    rationale:
      index % 2 === 0
        ? null
        : { url: 'https://example.org/rationale.json', hash: 'ab'.repeat(32) },
    type: 'treasury_withdrawals',
    governance_type: 'treasury_withdrawals',
    description: { tag: 'treasury_withdrawals' },
    status,
    expiration_epoch: 600,
    ratified_epoch: null,
    enacted_epoch: null,
    dropped_epoch: null,
    expired_epoch: status === 'expired' ? 600 : null,
    proposal: {
      title: `Governance action ${index}`,
      abstract: null,
      rationale: null,
      type: 'treasury_withdrawals',
      anchorHash: null,
      txHash: 'ab'.repeat(32),
    },
    votingBodies: ['drep'],
    securityRelevant: false,
    bootstrapPhase: false,
    tallyState: status === 'voting_open' ? 'open' : 'final',
    evaluationEpoch: 600,
    tallies: [
      {
        body: 'drep',
        yes: 3,
        no: 2,
        abstain: 1,
        yesStakeLovelace: '300',
        noStakeLovelace: '200',
        abstainStakeLovelace: '100',
        yesPercentage: 60,
        noPercentage: 40,
        explicitNoPercentage: null,
        threshold: 66.67,
        membersSeated: null,
        seatedYes: null,
        seatedNo: null,
        seatedAbstain: null,
        seatedNotVoted: null,
        availability: [],
      },
    ],
  };
}
export function votesPage(page = 1): DRepGovActionsVotes {
  return {
    data: Array.from({ length: page === 3 ? 1 : 5 }, (_, i) =>
      votesRow((page - 1) * 5 + i),
    ),
    currentPage: page,
    itemsPerPage: 5,
    totalItems: 11,
    totalPages: 3,
    totals: {
      yes: 35,
      no: 4,
      abstain: 2,
      didNotVote: 5,
      votes: 41,
      actions: 46,
    },
    totalsReason: null,
    updatedAt: '2026-11-30T10:00:00Z',
    epoch: 600,
    chainEpoch: 600,
  };
}
