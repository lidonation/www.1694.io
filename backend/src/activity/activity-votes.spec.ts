import { describe, expect, it } from 'vitest';
import { bech32 } from 'bech32';
import {
  ACTIVITY_DELEGATIONS_PAGE,
  ACTIVITY_EVENTS_PAGE,
  type ActivityDelegation,
  type ActivityVote,
} from '../governance/gateway-activity';
import { fakeActivity } from '../../test/gateway-actions.fake';
import {
  readDelegationWindow,
  readVoteWindow,
  voterHashes,
  VOTE_WINDOW_PAGES,
} from './activity-votes';

const A = 'aa'.repeat(32);
const CREDENTIAL = 'cd'.repeat(28);
/** One DRep key credential as CIP-129 (header 0x22). */
const cip129 = bech32.encode(
  'drep',
  bech32.toWords(Buffer.from(`22${CREDENTIAL}`, 'hex')),
  128,
);
const cast = (second: number, n = second): ActivityVote => ({
  id: `${n.toString(16).padStart(64, '0')}:0`,
  time: second * 1e6,
  voter: `drep${n}`,
  proposal_id: 'gov_action1x',
  ref: `${A}#0`,
  vote: 'yes',
  block_time: new Date(second * 1000).toISOString(),
  epoch: 10,
  anchor_url: null,
  anchor_hash: null,
  governance_type: 'info_action',
});
const log = (seconds: number[]) => seconds.map((s, i) => cast(s, i + 1));
const times = (votes: ActivityVote[]) => votes.map((v) => v.time / 1e6);
const VOTES = { category: 'vote' };

describe('DRep votes in the activity feed', () => {
  it('maps each decodable voter ID to its credential hash for naming', () => {
    expect(
      voterHashes([{ voter: cip129 }, { voter: 'drep_always_abstain' }]),
    ).toEqual({ [cip129]: CREDENTIAL });
  });

  it('reads a head poll from its position on, ascending from the anchor second', async () => {
    const activity = fakeActivity(() => Promise.resolve(log([1, 2, 3, 4])));
    const votes = await readVoteWindow(activity, VOTES, {
      head: true,
      since: 3e6,
      older: 2,
      newer: null,
    });
    expect(times(votes)).toEqual([3, 4]);
    expect(activity.calls).toEqual([
      { category: 'vote', order: 'asc', at: 3, limit: 100 },
    ]);
  });

  it('reads nothing for a head poll without a position', async () => {
    const activity = fakeActivity(() => Promise.resolve(log([1, 2])));
    expect(
      await readVoteWindow(activity, VOTES, {
        head: true,
        since: null,
        older: 2,
        newer: null,
      }),
    ).toEqual([]);
    expect(activity.calls).toEqual([]);
  });

  it('reads the newest page with the rows it needs and nothing older', async () => {
    const activity = fakeActivity(() => Promise.resolve(log([1, 2, 3, 4, 5])));
    const votes = await readVoteWindow(activity, VOTES, {
      head: false,
      since: null,
      older: 2,
      newer: null,
    });
    expect(times(votes)).toEqual([4, 5]);
    expect(activity.calls).toEqual([
      { category: 'vote', order: 'desc', limit: 3 },
    ]);
  });

  it('reads both sides of a position, ties included, and the newest vote for the head', async () => {
    const activity = fakeActivity(() =>
      Promise.resolve(log([1, 2, 2, 3, 4, 5, 6, 9])),
    );
    const votes = await readVoteWindow(activity, VOTES, {
      head: false,
      since: 4e6,
      older: 2,
      newer: 2,
    });
    expect(times(votes)).toEqual([2, 2, 3, 4, 5, 6, 9]);
    expect(activity.calls).toEqual(
      expect.arrayContaining([
        { category: 'vote', order: 'desc', at: 4, limit: 3 },
        { category: 'vote', order: 'asc', at: 4, limit: 3 },
        { category: 'vote', order: 'desc', limit: 1 },
      ]),
    );
  });

  it('passes the gateway after cursor through until a page edge clears its timestamp', async () => {
    // Three votes share second 2, so a three-row page must continue to keep them together.
    const activity = fakeActivity(() => Promise.resolve(log([1, 2, 2, 2, 3])));
    const votes = await readVoteWindow(activity, VOTES, {
      head: false,
      since: null,
      older: 2,
      newer: null,
    });
    expect(times(votes)).toEqual([2, 2, 2, 3]);
    expect(activity.calls).toEqual([
      { category: 'vote', order: 'desc', limit: 3 },
      { category: 'vote', order: 'desc', limit: 3, after: '3' },
    ]);
  });

  it('bounds a head poll to a fixed number of gateway pages', async () => {
    const activity = fakeActivity(() =>
      Promise.resolve(
        Array.from({ length: 100 * VOTE_WINDOW_PAGES + 50 }, (_, i) =>
          cast(10 + i, i + 1),
        ),
      ),
    );
    const votes = await readVoteWindow(activity, VOTES, {
      head: true,
      since: 10e6,
      older: 2,
      newer: null,
    });
    expect(votes).toHaveLength(100 * VOTE_WINDOW_PAGES);
    expect(activity.calls).toHaveLength(VOTE_WINDOW_PAGES);
  });

  it('reads delegations in smaller pages that reach as far as vote pages', async () => {
    const reach = ACTIVITY_EVENTS_PAGE * VOTE_WINDOW_PAGES;
    const delegations = Array.from(
      { length: reach + 50 },
      (_, i): ActivityDelegation => ({
        id: `${A}:${i}`,
        time: (10 + i) * 1e6,
        drep_id: cip129,
        stake_address: `stake_test1u${i}`,
        timestamp: new Date((10 + i) * 1000).toISOString(),
        epoch: 1500,
        amount_lovelace: null,
      }),
    );
    const activity = fakeActivity(undefined, () =>
      Promise.resolve(delegations),
    );
    const read = await readDelegationWindow(
      activity,
      { category: 'delegation' },
      { head: true, since: 10e6, older: 2, newer: null },
      { minimumLovelace: null, grouped: false, smallLovelace: 0n },
    );
    expect(read).toHaveLength(reach);
    expect(activity.calls).toHaveLength(reach / ACTIVITY_DELEGATIONS_PAGE);
    expect(
      activity.calls.every((call) => call.limit === ACTIVITY_DELEGATIONS_PAGE),
    ).toBe(true);
  });

  it('keeps replaced votes: each vote cast is its own event', async () => {
    const first = { ...cast(1, 1), voter: 'drep1', vote: 'no' as const };
    const again = { ...cast(2, 2), voter: 'drep1' };
    const activity = fakeActivity(() => Promise.resolve([first, again]));
    const votes = await readVoteWindow(activity, VOTES, {
      head: false,
      since: null,
      older: 7,
      newer: null,
    });
    expect(votes.map((v) => v.vote)).toEqual(['no', 'yes']);
  });
});
