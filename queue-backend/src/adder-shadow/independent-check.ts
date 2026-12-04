import type { BlockRef } from './adder-events';

/** Preview genesis (2022-10-25T00:00:00Z) with one-second slots: slot = unix time - offset. */
export const PREVIEW_SLOT_OFFSET = 1666656000;

export interface IndependentBlock {
  height: number;
  hash: string;
}
export interface RangeCheck {
  checked: number;
  mismatched: number[];
  missingFromShadow: number[];
  missingFromSource: number[];
}

/** Every height in [from, to] must exist in both and carry the same block hash. */
export function compareBlockRange(
  shadow: BlockRef[],
  independent: IndependentBlock[],
  from: number,
  to: number,
): RangeCheck {
  const ours = new Map(shadow.map((b) => [b.number, b.hash]));
  const theirs = new Map(independent.map((b) => [b.height, b.hash]));
  const result: RangeCheck = {
    checked: 0,
    mismatched: [],
    missingFromShadow: [],
    missingFromSource: [],
  };
  for (let h = from; h <= to; h++) {
    const a = ours.get(h);
    const b = theirs.get(h);
    if (!a) result.missingFromShadow.push(h);
    if (!b) result.missingFromSource.push(h);
    if (a && b) {
      result.checked++;
      if (a !== b) result.mismatched.push(h);
    }
  }
  return result;
}

export interface SetCheck {
  label: string;
  shadow: number;
  independent: number;
  shadowOnly: string[];
  independentOnly: string[];
}

export function compareSets(
  label: string,
  shadow: Iterable<string>,
  independent: Iterable<string>,
): SetCheck {
  const a = new Set(shadow);
  const b = new Set(independent);
  return {
    label,
    shadow: a.size,
    independent: b.size,
    shadowOnly: [...a].filter((x) => !b.has(x)).sort(),
    independentOnly: [...b].filter((x) => !a.has(x)).sort(),
  };
}

/** Passes only when blocks were compared and both sides hold every height in the range. */
export const checksPass = (range: RangeCheck, sets: SetCheck[]) =>
  range.checked > 0 &&
  range.mismatched.length === 0 &&
  range.missingFromShadow.length === 0 &&
  range.missingFromSource.length === 0 &&
  sets.every((s) => !s.shadowOnly.length && !s.independentOnly.length);
