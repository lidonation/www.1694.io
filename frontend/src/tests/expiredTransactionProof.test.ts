import type { Transaction } from '@emurgo/cardano-serialization-lib-asmjs';
import { expiredTransactionProof } from '@/lib/expiredTransactionProof';
const witness = (key: string) => ({
  vkey: () => ({
    public_key: () => ({
      to_hex: () => key,
      hash: () => ({ to_hex: () => key }),
    }),
  }),
  signature: () => ({ to_hex: () => 'sig' }),
  to_json: () => JSON.stringify({ vkey: key, signature: 'sig' }),
});
const transaction = (keys = ['payment', 'drep']) => ({
  body: () => ({
    required_signers: () => ({
      len: () => 1,
      get: () => ({ to_hex: () => 'drep' }),
    }),
    to_hex: () => 'signed-body',
  }),
  witness_set: () => ({
    vkeys: () => ({
      len: () => keys.length,
      get: (index: number) => witness(keys[index]),
    }),
  }),
});
it('returns the DRep witness rather than the first payment witness, with its signed body', () => {
  expect(
    expiredTransactionProof(transaction() as unknown as Transaction),
  ).toEqual({
    vkey: 'drep',
    signature: 'sig',
    body: 'signed-body',
  });
});
it('refuses a transaction without the required signature', () => {
  expect(() =>
    expiredTransactionProof(transaction(['payment']) as unknown as Transaction),
  ).toThrow();
});
