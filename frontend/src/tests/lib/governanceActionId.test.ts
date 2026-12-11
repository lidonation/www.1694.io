import { bech32 } from 'bech32';
import { expect, test, vi } from 'vitest';
import {
  canonicalGovernanceActionId,
  governanceActionRef,
} from '@/lib/governanceActionId';
const hash = 'ab'.repeat(32);
const encoded = (index: number) =>
  bech32.encode(
    'gov_action',
    bech32.toWords([
      ...Buffer.from(hash, 'hex'),
      ...Buffer.from(
        index.toString(16).padStart(index > 255 ? 4 : 2, '0'),
        'hex',
      ),
    ]),
    128,
  );
test('canonicalizes CIP-129, uppercase, bare hashes and decoded hash#index aliases', () => {
  expect(canonicalGovernanceActionId(hash)).toBe(encoded(0));
  for (const index of [0, 1, 255, 256, 65535]) {
    expect(canonicalGovernanceActionId(`${hash.toUpperCase()}#${index}`)).toBe(
      encoded(index),
    );
    expect(canonicalGovernanceActionId(encoded(index).toUpperCase())).toBe(
      encoded(index),
    );
  }
});
test('rejects bad checksum/prefix/length, wrong index and undecoded locators', () => {
  for (const input of [
    '',
    'bad',
    hash.slice(1),
    `${hash}#65536`,
    `${hash}#-1`,
    `${hash}#1.5`,
    `${hash}%231`,
    encoded(0).slice(0, -1),
    bech32.encode('drep', bech32.toWords(Buffer.alloc(33)), 128),
    bech32.encode('gov_action', bech32.toWords(Buffer.alloc(32)), 128),
  ]) {
    expect(canonicalGovernanceActionId(input), input).toBeNull();
  }
});
test('bounded generated references retain all transaction bytes and index', () => {
  for (let seed = 0; seed < 80; seed++) {
    const bytes = Array.from(
      { length: 33 },
      (_, n) => (seed * 19 + n * 31) % 256,
    );
    const id = canonicalGovernanceActionId(
      `${Buffer.from(bytes.slice(0, 32)).toString('hex')}#${bytes[32]}`,
    )!;
    expect(bech32.fromWords(bech32.decode(id, 128).words)).toEqual(bytes);
  }
});

test('canonical locator parsing works without a Node Buffer global in a browser', () => {
  const expected = encoded(0);
  vi.stubGlobal('Buffer', undefined);
  try {
    expect(canonicalGovernanceActionId(hash)).toBe(expected);
  } finally {
    vi.unstubAllGlobals();
  }
});

test('a gov_action id and its transaction reference convert both ways', () => {
  for (const index of [0, 3, 255, 256, 65535]) {
    expect(governanceActionRef(encoded(index))).toBe(`${hash}#${index}`);
    expect(governanceActionRef(encoded(index).toUpperCase())).toBe(
      `${hash}#${index}`,
    );
  }
  expect(governanceActionRef(`${hash}#7`)).toBe(`${hash}#7`);
  expect(governanceActionRef('gov_action1nope')).toBeNull();
  expect(governanceActionRef(`${hash}#65536`)).toBeNull();
});
