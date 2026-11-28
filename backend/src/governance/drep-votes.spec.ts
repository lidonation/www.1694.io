import { describe, expect, it } from 'vitest';
import { mapDRepVote, type DRepVoteRow } from './drep-votes';
const row = {
  id: 'action',
  tx_hash: 'action-tx',
  cert_index: 0,
  vote: 'yes',
  vote_tx_hash: 'vote-tx',
  vote_time: '2026-01-01',
  vote_epoch: 0,
  anchor_url: 'ipfs://vote',
  anchor_hash: 'vote-hash',
  governance_type: null,
  status: 'expired',
  expiration_epoch: 0,
  proposal_rationale: 'proposal explanation',
} as DRepVoteRow;
describe('voting record response mapping', () => {
  it('returns exact chain identities, epoch zero and the vote anchor rather than proposal rationale', () => {
    expect(mapDRepVote(row)).toMatchObject({
      proposal_tx_hash: 'action-tx',
      gov_action_proposal_index: 0,
      vote_tx_hash: 'vote-tx',
      rationale: { url: 'ipfs://vote', hash: 'vote-hash' },
      time_voted: '2026-01-01T00:00:00.000Z',
      epoch_no: 0,
      type: null,
      description: { tag: null },
      expiration_epoch: 0,
    });
  });
  it('keeps an unrecognized stored type unknown', () => {
    expect(
      mapDRepVote({ ...row, governance_type: 'not-a-chain-type' }),
    ).toMatchObject({
      type: null,
      governance_type: null,
      description: { tag: null },
    });
  });
  it('never invents a vote date or epoch; missing anchors and missed votes remain null', () => {
    expect(
      mapDRepVote({
        ...row,
        vote_time: null,
        vote_epoch: 4,
        anchor_url: null,
        anchor_hash: null,
      }),
    ).toMatchObject({ time_voted: null, epoch_no: null, rationale: null });
    expect(
      mapDRepVote({
        ...row,
        vote: null,
        vote_tx_hash: null,
        vote_time: null,
        vote_epoch: null,
        anchor_url: null,
        anchor_hash: null,
      }),
    ).toMatchObject({
      vote: 'Did not vote',
      vote_tx_hash: null,
      time_voted: null,
      rationale: null,
    });
  });
});
