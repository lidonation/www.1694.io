import { expect, it } from 'vitest';
import unfunded from '../funding-groups/data/unfunded-2025-proposals-2026-12-30.json';
import links from '../funding-groups/data/budget-action-links-2026-12-18.json';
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

const projected = (id: string) =>
  projectSyncedProposals([ballotRecord(id, null)], source, cycle).rows[0];

it('reads the requested ada of a 2025 proposal from GovTool, with its source', () => {
  // MLabs Maintenance & Enhancement: Atlas PAB
  expect(projected('680d1b64565577986442d28e').requested).toMatchObject({
    availability: 'reported',
    value: 83478,
    unit: 'ADA',
    source: {
      name: 'GovTool',
      url: 'https://gov.tools/budget-proposals-2025/45.json',
      readAt: '2026-12-30',
    },
  });
});

it('says not published when GovTool has no amount for a checked proposal', () => {
  // Comprehensive Educational Comic: Universe of Cardano
  expect(projected('680d1b63565577986442d1e8').requested.availability).toBe(
    'not published',
  );
});

it('says not awarded only for proposals checked against every withdrawal', () => {
  const checked = projected('680d1b64565577986442d28e');
  expect(checked.awarded.availability).toBe('not awarded');
  expect(checked.paid.availability).toBe('not awarded');
  const unchecked = projected('a'.repeat(24));
  expect(unchecked.requested.availability).toBe('not imported');
  expect(unchecked.awarded.availability).toBe('not imported');
  expect(unchecked.paid.availability).toBe('not imported');
});

it('lists each unfunded proposal once, and none that has a treasury withdrawal', () => {
  const ids = unfunded.proposals.map(({ upstreamId }) => upstreamId);
  const linked = Object.values(links.cycles)
    .flat()
    .map(({ upstreamId }) => upstreamId);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids.filter((id) => linked.includes(id))).toEqual([]);
  expect(
    unfunded.proposals.every(
      ({ govtoolId, requestedAda }) =>
        (govtoolId === null) === (requestedAda === null) &&
        (requestedAda === null || requestedAda > 0),
    ),
  ).toBe(true);
});

it("reads the proposer's own text and links from the ballot", () => {
  const id = 'd'.repeat(24);
  const item = (id: string, content: string) => ({ id, title: id, content });
  const record = {
    ...ballotRecord(id, null),
    payload: {
      ballot: {
        title: 'Proposal',
        data: {
          details: 'What it is about.',
          collapsible: {
            items: [
              item('problem_statement', 'The problem.'),
              item('proposal_benefit', 'The benefit.'),
              item('deliverables', 'The deliverables.'),
              item('resourcing', 'The people.'),
              item('experience', 'The experience.'),
              item('maintain_and_support', 'The upkeep.'),
              item('unknown', 'Ignored.'),
            ],
          },
          links: [{ name: 'Site', url: 'https://example.org/' }],
        },
      },
    },
  };
  expect(
    projectSyncedProposals([record], source, cycle).details.get(id),
  ).toMatchObject({
    summary: 'What it is about.',
    answers: {
      problem: 'The problem.',
      benefit: 'The benefit.',
      deliverables: 'The deliverables.',
      resourcing: 'The people.',
      experience: 'The experience.',
      maintenance: 'The upkeep.',
    },
    links: [{ name: 'Site', url: 'https://example.org/' }],
  });
});

it('keeps a proposal whose ballot text has an unexpected shape', () => {
  const id = 'e'.repeat(24);
  const record = {
    ...ballotRecord(id, null),
    payload: {
      ballot: { title: 'Proposal', data: { collapsible: 'text', links: 3 } },
    },
  };
  const { rows, details, skipped } = projectSyncedProposals(
    [record],
    source,
    cycle,
  );
  expect(skipped).toBe(0);
  expect(rows).toHaveLength(1);
  expect(details.get(id)).not.toHaveProperty('answers');
});
