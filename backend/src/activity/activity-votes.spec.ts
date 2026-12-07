import { describe, expect, it } from 'vitest';
import { bech32 } from 'bech32';
import type { GatewayVote } from '../governance/gateway-votes';
import { canonicalActionId } from '../governance/action-id';
import {
  filterVotes,
  latestVotes,
  voterHashes,
  votesPerEpoch,
  windowVotes,
  type FeedVote,
} from './activity-votes';

const A = 'aa'.repeat(32);
const B = 'bb'.repeat(32);
const cast = (
  voter: string,
  tx: string,
  index: number,
  second: number,
  vote: GatewayVote['vote'] = 'yes',
): GatewayVote => ({
  tx_hash: second.toString(16).padStart(64, '0'),
  cert_index: 0,
  proposal_id: canonicalActionId(`${tx}#${index}`),
  proposal_tx_hash: tx,
  proposal_cert_index: index,
  voter_role: 'drep',
  voter,
  voter_has_script: false,
  vote,
  counted: true,
  epoch: 10,
  slot: second,
  voted_at: new Date(second * 1000).toISOString(),
  anchor_url: null,
  anchor_hash: null,
  voting_power: '1',
  power_epoch: 10,
});
const CREDENTIAL = 'cd'.repeat(28);
/** One DRep key credential as CIP-129 (header 0x22) and as legacy CIP-105. */
const cip129 = bech32.encode(
  'drep',
  bech32.toWords(Buffer.from(`22${CREDENTIAL}`, 'hex')),
  128,
);
const cip105 = bech32.encode(
  'drep',
  bech32.toWords(Buffer.from(CREDENTIAL, 'hex')),
  128,
);
const at = (seconds: number[]): FeedVote[] =>
  latestVotes(seconds.map((s, i) => cast(`drep${i}`, A, 0, s)));
const times = (votes: FeedVote[]) => votes.map((v) => v.time / 1e6);

describe('DRep votes in the activity feed', () => {
  it('keeps only each DRep’s latest vote per action, oldest first', () => {
    const votes = latestVotes([
      cast('drep1', A, 0, 30, 'no'),
      cast('drep2', A, 0, 20),
      cast('drep1', A, 0, 40, 'yes'),
      cast('drep1', B, 1, 10),
    ]);
    expect(votes.map((v) => [v.voter, v.ref, v.vote, v.time / 1e6])).toEqual([
      ['drep1', `${B}#1`, 'yes', 10],
      ['drep2', `${A}#0`, 'yes', 20],
      ['drep1', `${A}#0`, 'yes', 40],
    ]);
  });

  it('filters by DRep credential, whichever ID spelling the filter uses', () => {
    const votes = latestVotes([cast(cip129, A, 0, 1), cast('drep2', B, 1, 2)]);
    const typeOf = () => 'info_action';
    expect(filterVotes(votes, { drep: cip129 }, typeOf)).toHaveLength(1);
    expect(filterVotes(votes, { drep: cip105 }, typeOf)[0]?.voter).toBe(cip129);
  });

  it('maps each decodable voter ID to its credential hash for naming', () => {
    const votes = latestVotes([cast(cip129, A, 0, 1), cast('drep2', B, 1, 2)]);
    expect(voterHashes(votes)).toEqual({ [cip129]: CREDENTIAL });
  });

  it('filters by DRep, by action in either ID spelling, and by action type', () => {
    const votes = latestVotes([cast('drep1', A, 0, 1), cast('drep2', B, 1, 2)]);
    const typeOf = (ref: string) =>
      ref === `${B}#1` ? 'treasury_withdrawals' : 'info_action';
    expect(filterVotes(votes, { drep: 'drep2' }, typeOf)).toHaveLength(1);
    expect(filterVotes(votes, { action: `${A}#0` }, typeOf)[0].voter).toBe(
      'drep1',
    );
    expect(
      filterVotes(votes, { action: canonicalActionId(`${B}#1`) }, typeOf)[0]
        .voter,
    ).toBe('drep2');
    expect(
      filterVotes(votes, { type: 'treasury_withdrawals' }, typeOf)[0].voter,
    ).toBe('drep2');
    expect(filterVotes(votes, { action: 'nonsense' }, typeOf)).toEqual([]);
  });

  it('reads a head poll from its position on', () => {
    const votes = at([1, 2, 3, 4]);
    expect(
      times(
        windowVotes(votes, { head: true, since: 3e6, older: 2, newer: null }),
      ),
    ).toEqual([3, 4]);
  });

  it('reads the newest page with the rows it needs and nothing older', () => {
    const votes = at([1, 2, 3, 4, 5]);
    expect(
      times(
        windowVotes(votes, { head: false, since: null, older: 2, newer: null }),
      ),
    ).toEqual([4, 5]);
  });

  it('reads both sides of a position, ties included, and the newest vote for the head', () => {
    const votes = at([1, 2, 2, 3, 4, 5, 6, 9]);
    expect(
      times(
        windowVotes(votes, { head: false, since: 4e6, older: 2, newer: 2 }),
      ),
    ).toEqual([2, 2, 3, 4, 5, 6, 9]);
  });

  it('counts votes per activity epoch from the configured anchor', () => {
    const counts = votesPerEpoch(at([1, 2, 11]), 0, 10_000);
    expect([...counts]).toEqual([
      [0, 2],
      [1, 1],
    ]);
  });
});
