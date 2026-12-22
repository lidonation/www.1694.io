import { expect, test } from 'vitest';
import {
  currentExploreDestination,
  exploreDestinations,
  exploreGroups,
  exploreOwnPages,
} from '@/components/layout/explore';
import { NOTES_FOOTER_ENABLED } from '@/components/layout/footer';

test('every destination is offered once, with Notes behind the footer gate', () => {
  const offered = [
    'pulse',
    ...exploreGroups.flatMap(({ items }) => [...items]),
    ...exploreOwnPages.items,
  ];
  expect(new Set(offered).size).toBe(offered.length);
  expect([...offered].sort()).toEqual(
    Object.keys(exploreDestinations)
      .filter((key) => key !== 'notes' || NOTES_FOOTER_ENABLED)
      .sort(),
  );
});

test.each([
  ['/', 'home'],
  ['/dreps', 'aboutDreps'],
  ['/dreps/list', 'dreps'],
  ['/dreps/drep1example/votes', 'dreps'],
  ['/dreps/register', 'register'],
  ['/dreps/notes', 'notes'],
  ['/analytics', 'analytics'],
  ['/analytics/voting-bodies', 'votingBodies'],
  ['/voting-center/actions/gov_action1x', 'votingCenter'],
  ['/voting-center/record', 'record'],
  ['/cardano-governance-surveys/abc/0', 'surveys'],
  ['/learn/cip-1694', 'cip1694'],
  ['/cardano-governance-actions-extra', undefined],
  ['/notifications/settings', undefined],
])('%s belongs to %s', (path, destination) => {
  expect(currentExploreDestination(path)).toBe(destination);
});
