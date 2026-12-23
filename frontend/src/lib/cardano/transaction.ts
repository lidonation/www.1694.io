/**
 * Transaction building, witness assembly and UTxO helpers on Mesh
 * (`@meshsdk/transaction` + `@meshsdk/core-cst`). Replaces the CSL
 * `TransactionBuilder`, `TransactionUnspentOutput(s)`, `TransactionWitnessSet`
 * and `Transaction` usage in `useTransactionHandler`.
 *
 * Everything here is pure (no wallet, network or storage access) so the
 * encodings can be pinned by unit tests.
 */
import type { Asset, Protocol as MeshProtocol, UTxO } from '@meshsdk/common';
import {
  CardanoSDKSerializer,
  deserializeTxUnspentOutput,
  fromTxUnspentOutput,
  HexBlob,
  Serialization,
  Transaction,
  TransactionWitnessSet,
  TxCBOR,
} from '@meshsdk/core-cst';
import { MeshTxBuilder } from '@meshsdk/transaction';
import { bech32 } from 'bech32';
import type { Protocol } from '@/models/wallet';
import type { StandardizedUTXO } from '../../../types/api';
import {
  ATTRIBUTION_LABEL,
  ATTRIBUTION_PAYLOAD,
  attributionEnabled,
} from '../../../../packages/action-surveys/src/transaction-attribution.contract';
import { applyGovernanceTxParts, GovernanceTxPart } from './governance';
import { DEFAULT_TXN_TTL } from './constants';
import { isAdaOnlyUtxo } from './utxo';

export { isAdaOnlyUtxo };

export type { UTxO } from '@meshsdk/common';

export { DEFAULT_TXN_TTL };
const MAINNET_SHELLEY_START_UNIX = 1591566291;
const BYRON_SLOT_OFFSET = 4492800;

/** The 1 ADA output of the never-valid login transaction. */
export const EXPIRED_LOGIN_OUTPUT_LOVELACE = '1000000';
/** TTL slot 1: the login transaction can never be included in a block. */
export const EXPIRED_LOGIN_TTL_SLOT = 1;

/**
 * TTL estimate kept from the CSL implementation: a mainnet slot estimate from
 * wall-clock time plus ten times the default TTL. It is deliberately generous
 * so the same estimate is still in the future on Preview/Preprod.
 */
export const estimateTtlSlot = (nowMs: number = Date.now()): number =>
  Math.floor(nowMs / 1000 - MAINNET_SHELLEY_START_UNIX) +
  BYRON_SLOT_OFFSET +
  DEFAULT_TXN_TTL * 10;

/** The backend's (Koios-style) protocol parameters in Mesh's shape. */
export const toMeshProtocol = (protocol: Protocol): Partial<MeshProtocol> => ({
  minFeeA: Number(protocol.min_fee_a),
  minFeeB: Number(protocol.min_fee_b),
  keyDeposit: Number(protocol.key_deposit),
  poolDeposit: Number(protocol.pool_deposit),
  coinsPerUtxoSize: Number(protocol.coins_per_utxo_size),
  maxValSize: Number(protocol.max_val_size),
  maxTxSize: Number(protocol.max_tx_size),
});

// Mesh 1.9.1's serializer always attaches an empty Alonzo-style auxiliary data
// map (`d90103a0`) plus its hash, even when the transaction has no metadata or
// scripts. CSL emitted no auxiliary data, so drop that empty map again. Doing
// it inside the serializer also removes it from Mesh's fee-estimation pass, so
// the fee matches the transaction that is actually signed.
const EMPTY_AUXILIARY_DATA_CBOR = 'd90103a0';

export const stripEmptyAuxiliaryData = (txHex: string): string => {
  const tx = Transaction.fromCbor(TxCBOR(txHex));
  const auxiliaryData = tx.auxiliaryData();
  if (!auxiliaryData || auxiliaryData.toCbor() !== EMPTY_AUXILIARY_DATA_CBOR) {
    return txHex;
  }
  const body = tx.body();
  body.setAuxiliaryDataHash(undefined);
  return new Transaction(body, tx.witnessSet(), undefined).toCbor();
};

export class NoEmptyAuxiliaryDataSerializer extends CardanoSDKSerializer {
  constructor(protocolParams?: MeshProtocol) {
    super(protocolParams);
    const serializeTxBody = this.serializeTxBody;
    this.serializeTxBody = (txBuilderBody, params) =>
      stripEmptyAuxiliaryData(serializeTxBody(txBuilderBody, params));
  }

  serializeTxBodyWithMockSignatures(
    ...args: Parameters<
      CardanoSDKSerializer['serializeTxBodyWithMockSignatures']
    >
  ): string {
    return stripEmptyAuxiliaryData(
      super.serializeTxBodyWithMockSignatures(...args),
    );
  }
}

export const createMeshTxBuilder = (
  protocol: Protocol,
  governanceChangeAddress?: string,
): MeshTxBuilder => {
  const builder = new MeshTxBuilder({
    serializer: new NoEmptyAuxiliaryDataSerializer(),
    params: toMeshProtocol(protocol),
  });
  // The shared image substitutes these tokens at startup, so they are only
  // pattern-matched: a literal comparison would be folded by the minifier.
  const networkId = governanceChangeAddress?.startsWith('addr_test1')
    ? 0
    : governanceChangeAddress?.startsWith('addr1')
      ? 1
      : -1;
  if (
    new RegExp(`^${networkId}$`).test(
      process.env.NEXT_PUBLIC_NETWORK_ID ?? '',
    ) &&
    attributionEnabled(
      process.env.NEXT_PUBLIC_NETWORK_MODE,
      networkId,
      process.env.NEXT_PUBLIC_TRANSACTION_ATTRIBUTION_MAINNET,
    )
  ) {
    builder.metadataValue(ATTRIBUTION_LABEL, { ...ATTRIBUTION_PAYLOAD });
  }
  return builder;
};

/** CIP-30 `getUtxos()` entry (CBOR hex) to a Mesh UTxO. */
export const utxoFromCbor = (utxoCborHex: string): UTxO =>
  fromTxUnspentOutput(deserializeTxUnspentOutput(utxoCborHex));

/**
 * Backend (Blockfrost-shaped) UTxO to a Mesh UTxO. Unlike the CSL version,
 * which kept only the lovelace, native assets are kept so token-carrying
 * outputs are recognised and left out of coin selection.
 */
export const utxoFromStandardized = (utxo: StandardizedUTXO): UTxO => ({
  input: { txHash: utxo.tx_hash, outputIndex: utxo.output_index },
  output: {
    address: utxo.address,
    amount: utxo.amount.map((asset): Asset => ({
      unit: asset.unit,
      quantity: asset.quantity,
    })),
  },
});

const lovelaceOf = (utxo: UTxO): string =>
  utxo.output.amount.find((asset) => asset.unit === 'lovelace')?.quantity ??
  '0';

export const filterAdaOnlyUtxos = (utxos: UTxO[]): UTxO[] =>
  utxos.filter(isAdaOnlyUtxo);

/** The summary row the transaction modal keeps for each UTxO. */
export interface UtxoSummary {
  txid: string;
  txindx: number;
  amount: string;
  str: string;
  multiAssetStr: string;
  utxo: UTxO;
}

export const summarizeUtxo = (utxo: UTxO): UtxoSummary => {
  const { txHash, outputIndex } = utxo.input;
  const amount = lovelaceOf(utxo);
  const multiAssetStr = utxo.output.amount
    .filter((asset) => asset.unit !== 'lovelace')
    .map((asset) => {
      const policyIdHex = asset.unit.slice(0, 56);
      const assetNameHex = asset.unit.slice(56);
      const assetNameString = Buffer.from(assetNameHex, 'hex').toString();
      return `+ ${asset.quantity} + ${policyIdHex}.${assetNameHex} (${assetNameString})`;
    })
    .join('');
  return {
    txid: txHash,
    txindx: outputIndex,
    amount,
    str: `${txHash} #${outputIndex} = ${amount}`,
    multiAssetStr,
    utxo,
  };
};

/**
 * Unsigned delegation/governance transaction: the parts (certificates and
 * votes), ADA-only inputs chosen by Mesh's random-improve selection, change to
 * `changeAddress`, and the estimated TTL. Returns the CBOR hex with an empty
 * witness set.
 */
export const buildGovernanceTransaction = async ({
  protocol,
  utxos,
  changeAddress,
  parts,
  ttlSlot,
}: {
  protocol: Protocol;
  utxos: UTxO[];
  changeAddress: string;
  parts: GovernanceTxPart[];
  ttlSlot: number;
}): Promise<string> => {
  const adaOnlyUtxos = filterAdaOnlyUtxos(utxos);
  if (!adaOnlyUtxos.length) {
    throw new Error(
      'No ADA-only UTxOs available; move some ADA to an output without tokens',
    );
  }
  const builder = createMeshTxBuilder(protocol, changeAddress);
  applyGovernanceTxParts(builder, parts);
  return builder
    .selectUtxosFrom(adaOnlyUtxos)
    .changeAddress(changeAddress)
    .invalidHereafter(ttlSlot)
    .complete();
};

/**
 * The login proof transaction: 1 ADA to the wallet's own address with TTL slot
 * 1, so it is signable by the payment key but can never be submitted.
 */
export const buildExpiredLoginTransaction = async ({
  builder,
  utxos,
  outputAddress,
  changeAddress,
}: {
  builder: MeshTxBuilder;
  utxos: UTxO[];
  outputAddress: string;
  changeAddress: string;
}): Promise<string> =>
  builder
    .txOut(outputAddress, [
      { unit: 'lovelace', quantity: EXPIRED_LOGIN_OUTPUT_LOVELACE },
    ])
    .selectUtxosFrom(utxos)
    .changeAddress(changeAddress)
    .invalidHereafter(EXPIRED_LOGIN_TTL_SLOT)
    .complete();

/** Lower-cased CBOR hex of a transaction after checking it parses. */
export const parseTransactionCbor = (txHex: string): string => {
  const normalised = txHex.trim().toLowerCase();
  // The SDK's parser accepts an odd nibble or bytes after the transaction.
  // Reject both before forwarding the original signed bytes to submission.
  if (!/^(?:[0-9a-f]{2})+$/.test(normalised)) {
    throw new Error('Transaction must contain whole bytes of hex');
  }
  const reader = new Serialization.CborReader(HexBlob(normalised));
  reader.readEncodedValue();
  if (reader.getBytesRemaining() !== 0) {
    throw new Error('Unexpected data after the signed transaction');
  }
  Transaction.fromCbor(TxCBOR(normalised));
  return normalised;
};

export const transactionId = (txHex: string): string =>
  Transaction.fromCbor(TxCBOR(txHex)).getId();

/**
 * Signed transaction from the unsigned one and the witness set a CIP-30
 * wallet returned from `signTx(tx, true)`. As before, only the wallet's vkey
 * witnesses are kept; the body bytes are reused untouched so the signatures
 * stay valid.
 */
export const assembleSignedTransaction = (
  unsignedTxHex: string,
  walletWitnessSetHex: string,
): string => {
  const tx = Transaction.fromCbor(TxCBOR(unsignedTxHex));
  const walletWitnessSet = TransactionWitnessSet.fromCbor(
    HexBlob(walletWitnessSetHex),
  );
  const vkeys = walletWitnessSet.vkeys();
  if (!vkeys || vkeys.size() === 0) {
    throw new Error('No vkey witnesses returned from wallet');
  }
  const witnessSet = new TransactionWitnessSet();
  witnessSet.setVkeys(vkeys);
  return new Transaction(tx.body(), witnessSet, tx.auxiliaryData()).toCbor();
};

export interface VkeyWitnessJson {
  /** Bech32 `ed25519_pk1…` public key, as CSL's JSON form gave it. */
  vkey: string;
  /** Hex Ed25519 signature. */
  signature: string;
}

/** First vkey witness of a signed transaction, in CSL's JSON shape. */
export const firstVkeyWitness = (signedTxHex: string): VkeyWitnessJson => {
  const witness = Transaction.fromCbor(TxCBOR(signedTxHex))
    .witnessSet()
    .vkeys()
    ?.values()[0];
  if (!witness) {
    throw new Error('Signed transaction has no vkey witnesses');
  }
  return {
    vkey: bech32.encode(
      'ed25519_pk',
      bech32.toWords(Buffer.from(witness.vkey(), 'hex')),
    ),
    signature: witness.signature(),
  };
};
