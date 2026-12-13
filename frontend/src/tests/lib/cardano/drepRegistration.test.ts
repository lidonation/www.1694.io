/** @vitest-environment node */
import { expect, test, vi } from 'vitest';
import type { MeshTxBuilder } from '@meshsdk/transaction';
import {
  applyGovernanceTxParts,
  drepRegistrationCertificate,
} from '@/lib/cardano/governance';

const key = '11'.repeat(28);
const deposit = '713000000';

test.each([
  undefined,
  { anchorUrl: 'ipfs://profile', anchorDataHash: 'ab'.repeat(32) },
])('passes the exact deposit and optional anchor to Mesh: %j', (anchor) => {
  const register = vi.fn();
  const cert = drepRegistrationCertificate(key, deposit, anchor);
  expect(cert).toMatchObject({ kind: 'drepRegistration', deposit });
  expect('anchor' in cert).toBe(Boolean(anchor));
  applyGovernanceTxParts(
    { drepRegistrationCertificate: register } as unknown as MeshTxBuilder,
    [cert],
  );
  expect(register).toHaveBeenCalledWith(cert.drepId, anchor, deposit);
});

test('rejects missing or fractional deposits', () => {
  for (const value of ['', 'NaN', '1.2', '-1']) {
    expect(() => drepRegistrationCertificate(key, value)).toThrow();
  }
});

test.each([
  undefined,
  { anchorUrl: 'ipfs://profile', anchorDataHash: 'ab'.repeat(32) },
])(
  'serializes the exact deposit in a wallet-funded transaction: %j',
  async (anchor) => {
    const { Serialization, TxCBOR } = await import('@meshsdk/core-cst');
    const { prepareRegistration } =
      await import('@/lib/cardano/drepRegistration');
    const { default: fixture } = await import('./cslFixtures.json');
    const { utxoFromCbor } = await import('@/lib/cardano/transaction');
    const protocol = fixture.protocol as import('@/models/wallet').Protocol;
    const input = utxoFromCbor(fixture.utxos.walletCborHex[0]);
    const balance = BigInt(input.output.amount[0].quantity);
    const liveDeposit = '713000';
    const api = {
      getUtxos: async () => [fixture.utxos.walletCborHex[0]],
    } as import('@/models/wallet').CardanoApiWallet;
    const built = await prepareRegistration(
      api,
      { change: fixture.addresses.baseHex, id: '', keyHash: key },
      { protocol, deposit: liveDeposit },
      anchor,
    );
    const ledger = Serialization.Transaction.fromCbor(
      TxCBOR(built.transaction),
    ).body();
    const cert = ledger
      .certs()
      ?.values()[0]
      ?.asRegisterDelegateRepresentativeCert();
    expect(cert?.deposit()).toBe(BigInt(liveDeposit));
    expect(cert?.anchor()?.toCore()).toEqual(
      anchor
        ? { url: anchor.anchorUrl, dataHash: anchor.anchorDataHash }
        : undefined,
    );
    expect(ledger.fee()).toBe(built.fee);
    expect(ledger.outputs()[0]?.amount().coin()).toBe(
      balance - BigInt(liveDeposit) - built.fee,
    );
  },
);
