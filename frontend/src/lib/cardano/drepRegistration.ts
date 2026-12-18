import { blake2bHex } from 'blakejs';
import type { Anchor } from '@meshsdk/common';
import { Serialization, TxCBOR } from '@meshsdk/core-cst';
import type { CardanoApiWallet, Protocol } from '@/models/wallet';
import { getDRepRegStatus } from '@/services/requests/getDRepRegStatus';
import axios from '@/services/axiosInstance';
import { CONFIGURED_NETWORK_ID } from '@/constants';
import { addressHexToBech32, drepKeyHashToBech32 } from './address';
import {
  applyGovernanceTxParts,
  drepRegistrationCertificate,
} from './governance';
import {
  createMeshTxBuilder,
  estimateTtlSlot,
  utxoFromCbor,
} from './transaction';

export class RegistrationError extends Error {
  constructor(
    readonly state:
      | 'wrongNetwork'
      | 'unsupported'
      | 'already'
      | 'walletChanged'
      | 'depositError'
      | 'insufficient',
  ) {
    super(state);
  }
}

export async function registrationIdentity(api: CardanoApiWallet) {
  const network = await api.getNetworkId();
  if ((network !== 0 && network !== 1) || network !== CONFIGURED_NETWORK_ID)
    throw new RegistrationError('wrongNetwork');
  const pubKey = await api.cip95?.getPubDRepKey().catch(() => undefined);
  if (!pubKey || !/^[a-f\d]{64}$/i.test(pubKey))
    throw new RegistrationError('unsupported');
  const keyHash = blake2bHex(Buffer.from(pubKey, 'hex'), undefined, 28);
  const change = await api.getChangeAddress();
  return { keyHash, id: drepKeyHashToBech32(keyHash), change };
}

export async function registrationStatus(id: string) {
  const result = await getDRepRegStatus(id);
  if (typeof result?.registered !== 'boolean')
    throw new Error('DRep status unavailable');
  return {
    registered: result.registered === true,
    retired: result.retired === true,
  };
}

export async function registrationParameters() {
  const { data } = await axios.get<Protocol>('/dreps/registration/parameters');
  const deposit = String(data?.drep_deposit);
  if (
    !/^\d+$/.test(deposit) ||
    !Number.isSafeInteger(Number(deposit)) ||
    !Object.values({
      minFeeA: data.min_fee_a,
      minFeeB: data.min_fee_b,
      coinsPerUtxoSize: data.coins_per_utxo_size,
      maxTxSize: data.max_tx_size,
      maxValSize: data.max_val_size,
    }).every(
      (value) =>
        /^\d+$/.test(String(value)) && Number.isSafeInteger(Number(value)),
    )
  )
    throw new RegistrationError('depositError');
  return { protocol: data, deposit };
}

export async function registrationInputs(api: CardanoApiWallet) {
  const inputs = ((await api.getUtxos()) ?? []).map(utxoFromCbor);
  const balance = inputs.reduce(
    (total, input) =>
      total +
      input.output.amount.reduce(
        (sum, asset) =>
          asset.unit === 'lovelace' ? sum + BigInt(asset.quantity) : sum,
        BigInt(0),
      ),
    BigInt(0),
  );
  return { inputs, balance };
}

export async function prepareRegistration(
  api: CardanoApiWallet,
  identity: Awaited<ReturnType<typeof registrationIdentity>>,
  params: Awaited<ReturnType<typeof registrationParameters>>,
  anchor?: Anchor,
) {
  const { inputs, balance } = await registrationInputs(api);
  const deposit = BigInt(params.deposit);
  if (!inputs.length || balance < deposit + BigInt(params.protocol.min_fee_b))
    throw new RegistrationError('insufficient');
  const changeAddress = addressHexToBech32(identity.change);
  const builder = createMeshTxBuilder(params.protocol, changeAddress);
  applyGovernanceTxParts(builder, [
    drepRegistrationCertificate(identity.keyHash, params.deposit, anchor),
  ]);
  let transaction: string;
  try {
    transaction = await builder
      .selectUtxosFrom(inputs)
      .changeAddress(changeAddress)
      .invalidHereafter(estimateTtlSlot())
      .complete();
  } catch (error) {
    if (
      error instanceof Error &&
      /insufficient|not enough|UTxO selection|negative balance/i.test(
        error.message,
      )
    )
      throw new RegistrationError('insufficient');
    throw error;
  }
  return {
    transaction,
    fee: Serialization.Transaction.fromCbor(TxCBOR(transaction)).body().fee(),
  };
}
