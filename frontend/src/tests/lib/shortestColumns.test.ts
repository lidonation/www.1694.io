import { expect, test } from 'vitest';
import { shortestColumns } from '@/lib/shortestColumns';
test('places each card in the shortest column, retaining source order and left tie-break', () => {
  expect(shortestColumns([300, 100, 150, 80], 24)).toEqual([
    { column: 1, top: 0, height: 300 },
    { column: 2, top: 0, height: 100 },
    { column: 2, top: 124, height: 150 },
    { column: 2, top: 298, height: 80 },
  ]);
});
test('with no links the provenance card goes beside voting record', () => {
  expect(shortestColumns([200, 90], 24).map((x) => x.column)).toEqual([1, 2]);
});
