import { expect, it } from 'vitest';
import lists from '../funding-groups/data/proposal-lists-2026-11-19.json';
import { proposalListRowSchema } from './proposal-list.contract';
import {
  mergeSyncedProposals,
  projectSyncedProposals,
  upstreamFreshness,
} from './synced-proposals.reader';

const cycle = {
  steps: [{ key: 'drep-signalling', label: 'DRep poll', position: 1 }],
} as never;
const source = {
  last_success_at: new Date('2026-12-17T17:00:00Z'),
  frozen_at: null,
  module_vote_slug: null,
};
const ballotRecord = (id: string, options: unknown) => ({
  module_proposal_id: null,
  ballot_proposal_id: id,
  read_at: new Date('2026-12-17T17:00:00Z'),
  upstream_updated_at: null,
  withdrawn: false,
  payload: { ballot: { title: `Proposal ${id.slice(0, 1)}` } },
  options,
  result_state: 'live' as const,
  certified_at: null,
});

it('retains the chain action for the reviewed pair, but does not dedupe titles', () => {
  const stored = lists[0].proposalList.rows
    .slice(0, 2)
    .map((row) => proposalListRowSchema.parse(row));
  const ids = ['a', 'b', 'c'].map((value) => value.repeat(24));
  const synced = ids.map((id) => ({
    ...stored[0],
    id,
    action: null,
    upstream: { moduleId: id, ekklesiaId: null, withdrawn: false },
  }));
  const action = stored[0].action;
  if (!action) throw new Error('Expected treasury withdrawal fixture');
  const rows = mergeSyncedProposals(stored, synced, { [ids[0]]: action.id });
  expect(rows).toHaveLength(4);
  expect(rows[0]).toMatchObject({
    id: stored[0].id,
    action,
    upstream: { moduleId: ids[0] },
  });
  expect(rows.slice(2).map(({ id }) => id)).toEqual(ids.slice(1));
});

it('uses the last successful sync, with a strict two-hour boundary and a freeze override', () => {
  const source = {
    last_success_at: new Date('2026-12-17T17:00:00Z'),
    frozen_at: null,
    module_vote_slug: 'budget',
  };
  const twoHours = source.last_success_at.getTime() + 7200000;
  expect(upstreamFreshness(source, twoHours)).toEqual({
    basis: 'upstream-sync',
    readAt: source.last_success_at.toISOString(),
    stale: false,
    final: false,
  });
  expect(upstreamFreshness(source, twoHours + 1).stale).toBe(true);
  expect(upstreamFreshness({ ...source, last_success_at: null }).stale).toBe(
    true,
  );
  expect(upstreamFreshness({ ...source, frozen_at: new Date() })).toMatchObject(
    { final: true, stale: false },
  );
});

it('reads the DRep group when results are grouped, so stake tallies are not mixed in', () => {
  const tally = (yes: number, no: number) => [
    { label: 'Yes', count: yes, votingPower: String(yes * 1000) },
    { label: 'No', count: no, votingPower: String(no * 1000) },
  ];
  const { rows } = projectSyncedProposals(
    [
      ballotRecord('a'.repeat(24), {
        results: tally(10, 10),
        resultsByGroup: {
          drep: { results: tally(3, 1) },
          stake: { results: tally(7, 9) },
        },
      }),
      ballotRecord('b'.repeat(24), {
        results: tally(1, 1),
        resultsByGroup: { stake: { results: tally(1, 1) } },
      }),
    ],
    source,
    cycle,
  );
  expect(rows[0].upstreamPoll).toMatchObject({ yesShare: 75, responses: 4 });
  expect(rows[1].upstreamPoll).toBeNull();
});

it('skips an invalid synced record without hiding the rest of the cycle', () => {
  const invalid: (string | null)[] = [];
  const result = projectSyncedProposals(
    [
      ballotRecord('a'.repeat(24), null),
      { ...ballotRecord('b'.repeat(24), null), payload: { ballot: {} } },
    ],
    source,
    cycle,
    (id) => invalid.push(id),
  );
  expect(result.rows.map(({ id }) => id)).toEqual(['a'.repeat(24)]);
  expect(result.details.has('a'.repeat(24))).toBe(true);
  expect(result.skipped).toBe(1);
  expect(invalid).toEqual(['b'.repeat(24)]);
});
