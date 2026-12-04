import { describe, expect, it } from 'vitest';
import {
  PREVIEW_SLOT_OFFSET,
  checksPass,
  compareBlockRange,
  compareSets,
} from './independent-check';

describe('independent Preview comparison', () => {
  const shadow = [
    { number: 10, slot: 100, hash: 'a' },
    { number: 11, slot: 120, hash: 'b' },
    { number: 12, slot: 140, hash: 'c' },
  ];

  it('passes only when every height matches the independent source', () => {
    const range = compareBlockRange(
      shadow,
      [
        { height: 10, hash: 'a' },
        { height: 11, hash: 'b' },
        { height: 12, hash: 'c' },
      ],
      10,
      12,
    );
    expect(range).toEqual({
      checked: 3,
      mismatched: [],
      missingFromShadow: [],
      missingFromSource: [],
    });
    expect(checksPass(range, [compareSets('votes', ['x'], ['x'])])).toBe(true);
  });

  it('reports forked, missing and extra records instead of passing', () => {
    const range = compareBlockRange(
      shadow.slice(0, 2),
      [
        { height: 10, hash: 'a' },
        { height: 11, hash: 'fork' },
        { height: 12, hash: 'c' },
      ],
      10,
      12,
    );
    expect(range.mismatched).toEqual([11]);
    expect(range.missingFromShadow).toEqual([12]);
    const votes = compareSets('votes', ['x', 'y'], ['y', 'z']);
    expect(votes).toMatchObject({ shadowOnly: ['x'], independentOnly: ['z'] });
    expect(checksPass(range, [votes])).toBe(false);
  });

  it('fails when the independent source returns nothing or skips heights', () => {
    const empty = compareBlockRange(shadow, [], 10, 12);
    expect(empty.checked).toBe(0);
    expect(checksPass(empty, [])).toBe(false);
    const partial = compareBlockRange(
      shadow,
      [
        { height: 10, hash: 'a' },
        { height: 11, hash: 'b' },
      ],
      10,
      12,
    );
    expect(partial.missingFromSource).toEqual([12]);
    expect(checksPass(partial, [])).toBe(false);
  });

  it('uses the Preview genesis offset observed at the recorded tip', () => {
    expect(1796361723 - PREVIEW_SLOT_OFFSET).toBe(129705723);
  });
});
