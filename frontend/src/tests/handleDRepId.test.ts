import { bech32 } from 'bech32';
import { expect, test } from 'vitest';
import { handleDRepId } from '@/lib/handleDRepId';

test('canonicalizes verified key and script DRep IDs without changing their credentials', () => {
  const hash = Array.from({ length: 28 }, (_, index) => index);
  for (const [prefix, header] of [
    ['drep', 0x22],
    ['drep_script', 0x23],
  ] as const) {
    const legacy = bech32.encode(prefix, bech32.toWords(hash), 200);
    const canonical = bech32.encode(
      'drep',
      bech32.toWords([header, ...hash]),
      200,
    );
    expect(handleDRepId(legacy)).toBe(canonical);
    expect(handleDRepId(canonical)).toBe(canonical);
  }
  expect(handleDRepId('anonymous')).toBeNull();
  expect(handleDRepId('drep_always_abstain')).toBeNull();
  expect(
    handleDRepId(bech32.encode('drep', bech32.toWords([0x21, ...hash]), 200)),
  ).toBeNull();
});
