import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { afterEach, expect, test, vi } from 'vitest';
import { attributionEnabled } from './transaction-attribution.contract';
import { transactionMetadata } from './transaction-attribution';

const label = C.BigNum.from_str('16940');
const json = (data: C.GeneralTransactionMetadata | undefined, key: string) => {
  const value = data?.get(C.BigNum.from_str(key));
  return value
    ? (JSON.parse(
        C.decode_metadatum_to_json_str(
          value,
          C.MetadataJsonSchema.BasicConversions,
        ),
      ) as unknown)
    : undefined;
};

afterEach(() => {
  vi.unstubAllEnvs();
});

test('adds the app tag once, keeping governance and CIP-20 metadata intact', () => {
  vi.stubEnv('CARDANO_NETWORK', 'preview');
  const original = C.GeneralTransactionMetadata.new();
  original.insert(
    C.BigNum.from_str('1694'),
    C.TransactionMetadatum.new_text('governance'),
  );
  original.insert(
    C.BigNum.from_str('674'),
    C.encode_json_str_to_metadatum(
      JSON.stringify({ msg: ['é'.repeat(32)] }),
      C.MetadataJsonSchema.BasicConversions,
    ),
  );
  const before = original.to_hex();

  const tagged = transactionMetadata(0, original);

  expect(original.to_hex()).toBe(before);
  expect(json(tagged, '16940')).toEqual({ app: '1694.io', v: 1 });
  expect(json(tagged, '1694')).toBe('governance');
  expect(json(tagged, '674')).toEqual({ msg: ['é'.repeat(32)] });
  expect(tagged.keys().len()).toBe(3);
  expect(transactionMetadata(0, tagged)).toBe(tagged);
  expect(transactionMetadata(0)?.keys().len()).toBe(1);
});

test('never overwrites a payload already under the app label', () => {
  vi.stubEnv('CARDANO_NETWORK', 'preview');
  const original = C.GeneralTransactionMetadata.new();
  original.insert(label, C.TransactionMetadatum.new_text('other'));
  expect(transactionMetadata(0, original)).toBe(original);
});

test('tags Mainnet only after the deployment opts in', () => {
  vi.stubEnv('CARDANO_NETWORK', 'mainnet');
  expect(transactionMetadata(1)).toBeUndefined();
  vi.stubEnv('TRANSACTION_ATTRIBUTION_MAINNET', 'TRUE');
  expect(transactionMetadata(1)).toBeUndefined();
  vi.stubEnv('TRANSACTION_ATTRIBUTION_MAINNET', 'true');
  expect(json(transactionMetadata(1), '16940')).toEqual({
    app: '1694.io',
    v: 1,
  });
  expect(transactionMetadata(0)).toBeUndefined();
});

test.each<[string | undefined, number, string | undefined, boolean]>([
  ['preview', 0, undefined, true],
  ['preview', 1, 'true', false],
  ['mainnet', 1, undefined, false],
  ['mainnet', 1, 'false', false],
  ['mainnet', 1, 'true', true],
  ['mainnet', 0, 'true', false],
  ['testnet', 0, 'true', false],
  [undefined, 0, 'true', false],
  ['__NEXT_PUBLIC_NETWORK_MODE__', 1, 'true', false],
])(
  'network %s, id %i, Mainnet opt-in %s: %s',
  (network, networkId, optIn, expected) => {
    expect(attributionEnabled(network, networkId, optIn)).toBe(expected);
  },
);
