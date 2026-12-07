import { expect, test } from 'vitest';
import { readMatchRows } from '@/services/requests/drepMatch';

const row = (view: string, sharedActions: number) => ({
  view,
  given_name: view,
  match: {
    matchedActions: sharedActions,
    sharedActions,
    percentage: sharedActions < 5 ? null : 100,
  },
});

test('keeps API rank, caps the panel at five and omits unavailable scores', () => {
  const ranked = ['z', 'y', 'x', 'w', 'v', 'u'].map((id) => row(id, 5));
  expect(
    readMatchRows({ data: [row('small', 4), ...ranked] }).map((x) => x.view),
  ).toEqual(['z', 'y', 'x', 'w', 'v']);
  expect(
    readMatchRows({
      data: [
        row('small', 4),
        { view: 'public' },
        { view: 'auto', match: null },
      ],
    }),
  ).toEqual([]);
});
