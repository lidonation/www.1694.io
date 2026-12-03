import { expect, test } from 'vitest';
import { historicalPollSummary } from './historical-poll';

const action =
  '8ad3d454f3496a35cb0d07b0fd32f687f66338b7d60e787fc0a22939e5d8833e#0';
test('only explicitly researched Intersect 2025 proposals get the historical result, never invented shares', () => {
  expect(
    historicalPollSummary('intersect', '2025-cardano-budget', action),
  ).toMatchObject({
    passed: true,
    submitted: 194,
    passedCount: 40,
    closedAt: '2025-05-05T23:59:00Z',
    respondingStake: expect.stringContaining('3.8B'),
  });
  expect(
    historicalPollSummary('amaru', '2025-cardano-budget', action),
  ).toBeNull();
  expect(
    historicalPollSummary('intersect', 'cardano-budget-2026', action),
  ).toBeNull();
  expect(
    historicalPollSummary('intersect', '2025-cardano-budget', 'unknown'),
  ).toBeNull();
  expect(
    historicalPollSummary('intersect', '2025-cardano-budget', action),
  ).not.toHaveProperty('yes');
});
