import { expect, it } from 'vitest';
import { confirmedActions } from '../actions-proposals/synced-proposals.reader';
import links from './data/budget-action-links-2026-12-18.json';
import catalogue from './data/catalogue-v3.json';
import lists from './data/proposal-lists-2026-11-19.json';

const evidence: Record<string, RegExp> = {
  'intersect/2025-cardano-budget':
    /^https:\/\/2025budget\.intersectmbo\.org\/ballots\/680d1b63565577986442d123\/proposals\/([0-9a-f]{24})$/,
  'intersect/cardano-budget-2026':
    /^https:\/\/hydra-voting\.intersectmbo\.org\/votes\/cardano-budget-2026\/([0-9a-f]{24})$/,
};

it('links every on-chain Intersect withdrawal to exactly one proposal named by its own anchor', () => {
  expect(Object.keys(links.cycles).sort()).toEqual(Object.keys(evidence));
  for (const [key, pairs] of Object.entries(links.cycles)) {
    const [group, cycle] = key.split('/');
    const listed = lists.find(
      (list) => list.group === group && list.cycle === cycle,
    );
    const actions = catalogue.cycles.find(
      (row) => row.groupSlug === group && row.slug === cycle,
    )?.actions;
    expect(listed).toBeDefined();
    // Each stored on-chain proposal row has its upstream proposal, and nothing else does.
    expect(pairs.map(({ actionId }) => actionId).sort()).toEqual(
      listed?.proposalList.rows.map((row) => row.action?.id).sort(),
    );
    expect(new Set(pairs.map(({ upstreamId }) => upstreamId)).size).toBe(
      pairs.length,
    );
    for (const pair of pairs) {
      expect(actions?.some(({ id }) => id === pair.actionId)).toBe(true);
      expect(pair.reference.match(evidence[key])?.[1]).toBe(pair.upstreamId);
      expect(pair.anchor).toMatch(/^(ipfs|https):\/\//);
      expect(confirmedActions[key][pair.upstreamId]).toBe(pair.actionId);
    }
  }
  expect(
    Object.keys(confirmedActions['intersect/2025-cardano-budget']),
  ).toHaveLength(39);
  expect(
    Object.keys(confirmedActions['intersect/cardano-budget-2026']),
  ).toHaveLength(11);
});
