import { expect, test } from 'vitest';
import { matchesDirectoryDelegation } from '@/lib/directoryDelegation';

const raw = 'ab'.repeat(28);
const delegation = {
  drep_raw: raw,
  drep_view: 'legacy',
  has_script: false,
  tx_hash: null,
};
test('matches the credential across legacy and CIP-129 IDs, case independently', () => {
  expect(
    matchesDirectoryDelegation(delegation, {
      view: 'cip129',
      chainId: `22${raw.toUpperCase()}`,
    }),
  ).toBe(true);
  expect(
    matchesDirectoryDelegation(
      { ...delegation, drep_raw: `22${raw}` },
      { view: 'legacy', chainId: raw },
    ),
  ).toBe(true);
  expect(
    matchesDirectoryDelegation(delegation, {
      view: 'legacy',
      chainId: 'cd'.repeat(28),
    }),
  ).toBe(false);
});
test('does not equate a key-hash delegation with a script DRep of the same hash', () => {
  expect(
    matchesDirectoryDelegation(delegation, {
      view: 'script',
      chainId: `23${raw}`,
      type: 'scripted',
    }),
  ).toBe(false);
  expect(
    matchesDirectoryDelegation(
      { ...delegation, has_script: true },
      { view: 'script', chainId: `23${raw}`, type: 'scripted' },
    ),
  ).toBe(true);
  expect(
    matchesDirectoryDelegation(
      { ...delegation, has_script: null },
      { view: 'script', chainId: raw, type: 'scripted' },
    ),
  ).toBe(true);
});
test('does not equate missing, short or invalid credentials', () => {
  for (const value of [null, '', 'ab', 'z'.repeat(56)]) {
    expect(
      matchesDirectoryDelegation(
        { ...delegation, drep_raw: value },
        { view: 'legacy', chainId: value },
      ),
    ).toBe(false);
  }
  expect(
    matchesDirectoryDelegation(null, { view: 'legacy', chainId: raw }),
  ).toBe(false);
});
test.each(['drep_always_abstain', 'drep_always_no_confidence'])(
  'matches automatic option %s only by its own ID',
  (id) => {
    expect(
      matchesDirectoryDelegation(
        { ...delegation, drep_view: id, drep_raw: null },
        { view: id },
      ),
    ).toBe(true);
    expect(
      matchesDirectoryDelegation(
        { ...delegation, drep_view: id },
        { view: 'other', chainId: raw },
      ),
    ).toBe(false);
  },
);
