/** @vitest-environment node */
import { blake2bHex } from 'blakejs';
import { Serialization, TxCBOR } from '@meshsdk/core-cst';
import { expect, test, vi } from 'vitest';
import { CONFIGURED_NETWORK_ID } from '@/constants';
import { drepKeyHashToBech32 } from '@/lib/cardano/address';
import { retireDRep } from '@/lib/cardano/drepRetirement';
import { utxoFromCbor } from '@/lib/cardano/transaction';
import type { CardanoApiWallet } from '@/models/wallet';
import fixture from './cslFixtures.json';

vi.hoisted(() => vi.stubEnv('NEXT_PUBLIC_NETWORK_ID', '0'));
const get = vi.hoisted(() => vi.fn());
vi.mock('@/services/axiosInstance', () => ({ default: { get } }));
const publicKey = '11'.repeat(32);
const hash = blake2bHex(Buffer.from(publicKey, 'hex'), undefined, 28);
const id = drepKeyHashToBech32(hash);
const deposit = '713000000';
const setup = () => {
  const signTx = vi.fn().mockRejectedValue({ code: 2 });
  const submitTx = vi.fn();
  const getPubDRepKey = vi.fn().mockResolvedValue(publicKey);
  const api = {
    signTx,
    submitTx,
    getNetworkId: async () => CONFIGURED_NETWORK_ID,
    getChangeAddress: async () => fixture.addresses.baseHex,
    getUtxos: async () => [fixture.utxos.walletCborHex[0]],
    cip95: { getPubDRepKey },
  } as unknown as CardanoApiWallet;
  get.mockReset().mockImplementation(async (path: string) => ({
    data: path.endsWith('/retirement')
      ? { retired: false, deposit }
      : fixture.protocol,
  }));
  return {
    signTx,
    submitTx,
    getPubDRepKey,
    args: {
      api,
      drepId: id,
      isCurrent: () => true,
      onPhase: vi.fn(),
    },
  };
};

test('serializes the original deposit into wallet change with at least one spending input', async () => {
  const { args, signTx, submitTx } = setup();
  await expect(retireDRep(args)).resolves.toEqual({ state: 'declined' });
  expect(get).toHaveBeenCalledWith(`/dreps/${id}/retirement`);
  expect(args.onPhase).toHaveBeenCalledWith('waiting');
  expect(submitTx).not.toHaveBeenCalled();
  const body = Serialization.Transaction.fromCbor(
    TxCBOR(signTx.mock.calls[0][0]),
  ).body();
  const cert = body
    .certs()
    ?.values()[0]
    ?.asUnregisterDelegateRepresentativeCert();
  expect(cert?.deposit()).toBe(BigInt(deposit));
  expect(cert?.credential().hash).toBe(hash);
  expect(body.inputs().size()).toBe(1);
  const input = utxoFromCbor(fixture.utxos.walletCborHex[0]);
  expect(body.outputs()[0]?.amount().coin()).toBe(
    BigInt(input.output.amount[0].quantity) + BigInt(deposit) - body.fee(),
  );
});

test('rejects a different CIP-95 key before building or signing', async () => {
  const { args, signTx, submitTx, getPubDRepKey } = setup();
  getPubDRepKey.mockResolvedValue('ab'.repeat(32));
  await expect(retireDRep(args)).resolves.toEqual({ state: 'wrongKey' });
  expect(get).not.toHaveBeenCalled();
  expect(signTx).not.toHaveBeenCalled();
  expect(submitTx).not.toHaveBeenCalled();
});

test('rechecks the wallet after preparing and before asking for a signature', async () => {
  const { args, signTx, getPubDRepKey } = setup();
  getPubDRepKey
    .mockResolvedValueOnce(publicKey)
    .mockResolvedValue('ab'.repeat(32));
  await expect(retireDRep(args)).resolves.toEqual({ state: 'wrongKey' });
  expect(signTx).not.toHaveBeenCalled();
});
