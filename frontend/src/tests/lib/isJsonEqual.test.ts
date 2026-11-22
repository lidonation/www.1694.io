import { describe, expect, it } from '@jest/globals';
import { isJsonEqual } from '@/lib/isJsonEqual';

describe('isJsonEqual', () => {
  it('compares note batches by value, not reference', () => {
    const batch = () => [
      { note_id: 2, title: 'b', tags: ['x'], meta: { a: 1, b: null } },
      { note_id: 1, title: 'a', tags: [], meta: {} },
    ];
    expect(isJsonEqual(batch(), batch())).toBe(true);
  });

  it('ignores key order but not array order', () => {
    expect(isJsonEqual({ a: 1, b: 2 }, { b: 2, a: 1 })).toBe(true);
    expect(isJsonEqual([1, 2], [2, 1])).toBe(false);
  });

  it('detects changed, missing and extra values', () => {
    expect(isJsonEqual({ a: 1 }, { a: 2 })).toBe(false);
    expect(isJsonEqual({ a: 1 }, { a: 1, b: undefined })).toBe(false);
    expect(isJsonEqual([{ a: 1 }], [{ a: 1 }, { a: 1 }])).toBe(false);
    expect(isJsonEqual([], {})).toBe(false);
    expect(isJsonEqual(null, {})).toBe(false);
    expect(isJsonEqual(null, null)).toBe(true);
    expect(isJsonEqual(Number.NaN, Number.NaN)).toBe(true);
  });
});
