import { bech32 } from 'bech32';
import { describe, expect, test } from 'vitest';
import { budgetDrepIdentity, budgetDrepKey } from './budget-identity';

describe('budgetDrepIdentity', () => {
  const hash = '0f'.repeat(28);
  const cip129 = bech32.encode(
    'drep',
    bech32.toWords(Buffer.from(`22${hash}`, 'hex')),
  );

  test('encodes a hex key as the CIP-129 key-hash drep1 ID', () => {
    expect(budgetDrepIdentity(`hex:${hash}`)).toEqual({
      drepId: cip129,
      label: cip129,
    });
  });

  test('round-trips through the registry key', () => {
    const { drepId } = budgetDrepIdentity(`hex:${hash}`);
    expect(budgetDrepKey(drepId)).toBe(`hex:${hash}`);
  });

  test('keeps an undecodable alias as unlinked text', () => {
    expect(budgetDrepIdentity('id:some-alias')).toEqual({
      drepId: null,
      label: 'some-alias',
    });
  });
});
