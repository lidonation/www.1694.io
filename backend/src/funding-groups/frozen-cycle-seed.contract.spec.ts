import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import {
  freezeFingerprint,
  frozenCycleFileName,
  frozenCycleSeed,
  renderFrozenCycleSeed,
} from './frozen-cycle-seed.contract';

it.each([
  [
    'upstream-intersect-2025-cardano-budget-2025-05-08.json',
    'bc111c9f1d04c1dffc898703a279a98ed93d12172c5bb98d81ce3f1a73197ea5',
  ],
  [
    'upstream-intersect-cardano-budget-2026-2026-06-19.json',
    '5de74dadb853408b94f27bda3567bb262e501ee21e3e527e4fbea75ed1cc667c',
  ],
])(
  'pins the immutable v1 artifact %s including provenance and canonical bytes',
  (file, sha) => {
    const bytes = readFileSync(join(__dirname, 'data', file), 'utf8');
    const seed = frozenCycleSeed.parse(JSON.parse(bytes));
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(sha);
    expect(renderFrozenCycleSeed(seed)).toBe(bytes);
    expect(freezeFingerprint(seed)).toBe(seed.certification.fingerprint);
    expect(frozenCycleFileName(seed)).toBe(file);
  },
);
