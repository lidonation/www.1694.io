import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { afterEach, expect, test, vi } from 'vitest';
import { transactionMetadata } from './transaction-attribution';

const label = C.BigNum.from_str('674');
const tag = 'Built with 1694.io';
afterEach(() => {
  vi.unstubAllEnvs();
});

test('adds one line without modifying an existing 64-byte message or governance data', () => {
  vi.stubEnv('CARDANO_NETWORK', 'preview');
  const original = C.GeneralTransactionMetadata.new();
  const governance = C.BigNum.from_str('1694');
  original.insert(governance, C.TransactionMetadatum.new_text('governance'));
  const matches = (data: C.GeneralTransactionMetadata) => {
    const lines = data.get(label)?.as_map()?.get_str('msg').as_list();
    return Array.from({ length: lines?.len() ?? 0 }, (_, i) =>
      lines.get(i).as_text(),
    )
      .join('')
      .toLowerCase()
      .includes(tag.toLowerCase());
  };
  expect(matches(original)).toBe(false);
  const message = 'é'.repeat(32);
  original.insert(
    label,
    C.encode_json_str_to_metadatum(
      JSON.stringify({ msg: [message] }),
      C.MetadataJsonSchema.BasicConversions,
    ),
  );
  expect(matches(original)).toBe(false);
  const tagged = transactionMetadata(0, original);
  expect(matches(tagged)).toBe(true);
  expect(matches(original)).toBe(false);
  expect(tagged.get(governance).as_text()).toBe('governance');
  const lines = transactionMetadata(0, tagged)
    .get(label)
    .as_map()
    .get_str('msg')
    .as_list();
  expect(lines.len()).toBe(2);
  expect(lines.get(0).as_text()).toBe(message);
  expect(lines.get(1).as_text()).toBe(tag);
  expect(Buffer.byteLength(tag)).toBeLessThanOrEqual(64);
});

test('leaves incompatible metadata and non-Preview networks alone', () => {
  vi.stubEnv('CARDANO_NETWORK', 'preview');
  const original = C.GeneralTransactionMetadata.new();
  original.insert(label, C.TransactionMetadatum.new_text('unknown'));
  expect(transactionMetadata(0, original)).toBe(original);
  expect(transactionMetadata(1)).toBeUndefined();
  vi.stubEnv('CARDANO_NETWORK', 'mainnet');
  expect(transactionMetadata(0)).toBeUndefined();
});
