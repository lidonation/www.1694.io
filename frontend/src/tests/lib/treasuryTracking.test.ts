import { expect, test } from 'vitest';
import {
  milestoneRows,
  milestoneState,
  trackingProblem,
  unitAmount,
} from '@/lib/treasuryTracking';
import {
  er0004a,
  trackedDistributions,
  type TrackedState,
} from '@/dev/fixtures/treasuryTracking';

test('ER-0004a-25 keeps its 18 positions and marks the labels it repeats', () => {
  const rows = milestoneRows([...er0004a].reverse());
  expect(rows.map(({ position }) => position)).toEqual(
    Array.from({ length: 18 }, (_, i) => i + 1),
  );
  expect(rows.filter((r) => r.repeated).map((r) => [r.position, r.id])).toEqual(
    [
      [9, 'm-8'],
      [12, 'm-11'],
      [13, 'm-12'],
      [14, 'm-13'],
      [15, 'm-8'],
      [16, 'm-11'],
      [17, 'm-12'],
      [18, 'm-13'],
    ],
  );
});

test('a milestone that pays in two assets is one row, with ada last', () => {
  const rows = milestoneRows(
    trackedDistributions.stablecoin.contracts[0].milestones,
  );
  expect(rows).toHaveLength(4);
  expect(rows[0].amounts.map(({ asset }) => asset)).toEqual(['USDM', 'ADA']);
  expect(rows.every((r) => !r.repeated)).toBe(true);
});

test('only a scheduled milestone becomes ready, at the moment its date passes', () => {
  const claimFrom = '2026-07-15T00:00:00.000Z';
  const at = Date.parse(claimFrom);
  expect(milestoneState({ state: 'scheduled', claimFrom }, at - 1)).toBe(
    'scheduled',
  );
  expect(milestoneState({ state: 'scheduled', claimFrom }, at)).toBe('ready');
  expect(milestoneState({ state: 'paused', claimFrom }, at)).toBe('paused');
});

test.each([
  ['0', 6, '0'],
  ['1', 6, '0.000001'],
  ['1189560', 6, '1.18956'],
  ['569625624000000', 6, '569625624'],
  ['9007199254740993000001', 6, '9007199254740993.000001'],
  ['42', 0, '42'],
])('%s units with %i decimals are %s', (units, decimals, shown) =>
  expect(unitAmount(units, decimals)).toBe(shown),
);

test.each<[TrackedState, string | null]>([
  ['ada', null],
  ['stale', null],
  ['stablecoin', null],
  ['contract', 'contract'],
  ['wallet', 'wallet'],
  ['unmatched', 'unmatched'],
  ['unknown-contract', 'unknown-contract'],
  ['not-enacted', 'not-enacted'],
  ['unbalanced', 'unbalanced'],
  ['not-read', 'not-read'],
  ['off', 'off'],
])('page state %s gives the reason %s', (state, problem) =>
  expect(trackingProblem(trackedDistributions[state])).toBe(problem),
);

test('a record from an older API, or a project that was not found, is told apart', () => {
  expect(trackingProblem({ mode: 'unavailable' })).toBeNull();
  expect(trackingProblem({ mode: 'unavailable', basis: 'project' })).toBe(
    'project-not-found',
  );
});
