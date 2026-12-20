import { expect, test } from 'vitest';
import { cycleOptions } from '@/lib/cycleOptions';

const labels = {
  state: (state: string) => state,
  vote: 'Budget votes',
  grant: 'Grant rounds',
};
const cycle = (slug: string, position: number, round: 'vote' | 'grant') => ({
  slug,
  label: slug,
  state: 'closed' as const,
  position,
  round,
});

test('groups budget votes before grant rounds, newest first', () => {
  expect(
    cycleOptions(
      [
        cycle('2025-cardano-budget', 1, 'vote'),
        cycle('cardano-budget-2026', 2, 'vote'),
        cycle('intersect-grants-2024', 3, 'grant'),
        cycle('product-research-2026', 6, 'grant'),
      ],
      labels,
    ),
  ).toEqual([
    {
      value: 'cardano-budget-2026',
      label: 'cardano-budget-2026 · closed',
      group: 'Budget votes',
    },
    {
      value: '2025-cardano-budget',
      label: '2025-cardano-budget · closed',
      group: 'Budget votes',
    },
    {
      value: 'product-research-2026',
      label: 'product-research-2026 · closed',
      group: 'Grant rounds',
    },
    {
      value: 'intersect-grants-2024',
      label: 'intersect-grants-2024 · closed',
      group: 'Grant rounds',
    },
  ]);
});

test('leaves a group without grant rounds ungrouped', () => {
  expect(cycleOptions([cycle('fund-14', 1, 'vote')], labels)).toEqual([
    { value: 'fund-14', label: 'fund-14 · closed' },
  ]);
});
