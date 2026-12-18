import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { transactionMetadata } from '../common/transaction-attribution';
import { z } from 'zod';
import { isOfflineVoterRole } from '../auth/governance-session.contract';
import { feeError, MIN_DONATION } from './fees.contract';
import type { FeeDraft, VotingIntent } from './fees.contract';

const quantity = z
  .union([z.number().int().nonnegative(), z.string().regex(/^[0-9]{1,16}$/)])
  .transform(String);
const protocolSchema = z.object({
  min_fee_a: quantity,
  min_fee_b: quantity,
  key_deposit: quantity,
  pool_deposit: quantity,
  coins_per_utxo_size: quantity,
  max_val_size: quantity,
  max_tx_size: quantity,
});
const bn = (value: string | number | bigint) =>
  C.BigNum.from_str(String(value));
const coin = (input: C.TransactionUnspentOutput) =>
  BigInt(input.output().amount().coin().to_str());
export const inputRef = (input: C.TransactionInput) =>
  `${input.transaction_id().to_hex()}#${input.index()}`;
export const transactionInputRefs = (tx: C.FixedTransaction) => {
  const inputs = tx.body().inputs();
  return Array.from({ length: inputs.len() }, (_, i) =>
    inputRef(inputs.get(i)),
  );
};

export function paymentAddress(address: C.Address, network: number) {
  const key = address.payment_cred()?.to_keyhash();
  if (
    !key ||
    address.network_id() !== network ||
    ![
      C.AddressKind.Base,
      C.AddressKind.Enterprise,
      C.AddressKind.Pointer,
    ].includes(address.kind())
  )
    return feeError('invalid_payment_address');
  return key;
}

export function pureAda(input: C.TransactionUnspentOutput) {
  const output = input.output();
  return (
    !output.amount().multiasset() &&
    !output.data_hash() &&
    !output.plutus_data() &&
    !output.script_ref() &&
    coin(input) > 0n
  );
}

export const BATCH_TX_SIZE_MARGIN = 128;

export function transactionConfig(raw: unknown, measureOversize = false) {
  const protocol = protocolSchema.safeParse(raw);
  if (!protocol.success) return feeError('chain_unavailable', 503);
  const p = protocol.data;
  const maxTxSize = Number(p.max_tx_size);
  if (
    !Number.isSafeInteger(maxTxSize) ||
    maxTxSize <= 0 ||
    maxTxSize > 0xffff_ffff
  )
    return feeError('chain_unavailable', 503);
  const config = C.TransactionBuilderConfigBuilder.new()
    .fee_algo(C.LinearFee.new(bn(p.min_fee_a), bn(p.min_fee_b)))
    .coins_per_utxo_byte(bn(p.coins_per_utxo_size))
    .key_deposit(bn(p.key_deposit))
    .pool_deposit(bn(p.pool_deposit))
    .max_value_size(Number(p.max_val_size))
    // Sizing trials must balance before we can distinguish an oversized body from insufficient funds.
    .max_tx_size(measureOversize ? 0xffff_ffff : maxTxSize)
    .do_not_burn_extra_change(true)
    .build();
  return { config, coinsPerByte: bn(p.coins_per_utxo_size), maxTxSize };
}

interface BuildOptions {
  mode: FeeDraft['mode'];
  donation?: bigint;
  platformAddress?: C.Address;
  platformInputs?: C.TransactionUnspentOutput[];
  walletAddress?: C.Address;
  walletInputs?: C.TransactionUnspentOutput[];
  signer: C.Ed25519KeyHash;
  intent: VotingIntent;
  ttl: number;
  protocol: unknown;
  sizeMargin?: number;
  /** Inputs already spent by another transaction of the same ballot. */
  exclude?: ReadonlySet<string>;
}

/** The voter of a key-based intent, as the ledger reads it from the body. */
function voterKey(voter: C.Voter, role: VotingIntent['role']) {
  if (role === 'drep') return voter.to_drep_credential()?.to_keyhash();
  if (role === 'spo') return voter.to_stake_pool_key_hash();
  if (role === 'committee')
    return voter.to_constitutional_committee_hot_credential()?.to_keyhash();
  return undefined;
}

/** A certificate intent may only update the signing DRep, and nothing else. */
function updatesOnlyDrep(tx: C.FixedTransaction, signer: C.Ed25519KeyHash) {
  const certs = tx.body().certs();
  if (certs?.len() !== 1) return false;
  const update = certs.get(0).as_drep_update();
  return update?.voting_credential().to_keyhash()?.to_hex() === signer.to_hex();
}

export function buildFeeTransaction(options: BuildOptions) {
  const {
    mode,
    signer,
    intent,
    donation,
    platformAddress,
    walletAddress,
    ttl,
  } = options;
  const sponsored = mode === 'sponsored';
  if (donation !== undefined && donation < MIN_DONATION)
    return feeError('donation_below_minimum');
  if ((sponsored || donation !== undefined) && !platformAddress)
    return feeError('sponsorship_unavailable', 409);
  if ((!sponsored || donation !== undefined) && !walletAddress)
    return feeError('wallet_funding_required');
  if (!intent.metadata && !intent.votes && !intent.certificates)
    return feeError('empty_voting_intent');
  const { config, coinsPerByte, maxTxSize } = transactionConfig(
    options.protocol,
    options.sizeMargin !== undefined,
  );
  const minAda = (output: C.TransactionOutput) =>
    BigInt(
      C.min_ada_for_output(
        output,
        C.DataCost.new_coins_per_byte(coinsPerByte),
      ).to_str(),
    );
  const makeOutput = (address: C.Address, amount: bigint) =>
    C.TransactionOutput.new(address, C.Value.new(bn(amount)));
  const platformKey = platformAddress?.payment_cred()?.to_keyhash()?.to_hex();
  if (platformKey === signer.to_hex())
    return feeError('invalid_governance_signer');
  const network = (platformAddress ?? walletAddress).network_id();
  const unique = (inputs: C.TransactionUnspentOutput[]) =>
    [
      ...new Map(
        inputs
          .filter(
            (u) => pureAda(u) && !options.exclude?.has(inputRef(u.input())),
          )
          .map((u) => [inputRef(u.input()), u]),
      ).values(),
    ].sort((a, b) =>
      coin(a) === coin(b)
        ? inputRef(a.input()).localeCompare(inputRef(b.input()))
        : coin(a) > coin(b)
          ? -1
          : 1,
    );
  const platformCandidates = unique(options.platformInputs ?? []).filter(
    (u) => u.output().address().to_hex() === platformAddress?.to_hex(),
  );
  const offline = intent.offlineWitness || isOfflineVoterRole(intent.role);
  const walletCandidates = unique(options.walletInputs ?? []).filter((u) => {
    try {
      const key = paymentAddress(u.output().address(), network).to_hex();
      return key !== platformKey && (!offline || key !== signer.to_hex());
    } catch {
      return false;
    }
  });
  if (
    walletAddress &&
    paymentAddress(walletAddress, network).to_hex() === platformKey
  )
    return feeError('invalid_payment_address');
  // A pool or committee key signs away from the browser; the wallet signs only for its inputs.
  const walletSigners = new Set(offline ? [] : [signer.to_hex()]);
  const builder = C.TransactionBuilder.new(config);
  builder.set_ttl_bignum(bn(ttl));
  if (
    (!intent.votes && !intent.certificates) ||
    intent.requireExplicitSigner !== false
  )
    builder.add_required_signer(signer);
  const metadata = transactionMetadata(network, intent.metadata);
  if (metadata) builder.set_metadata(metadata);
  if (intent.votes) builder.set_voting_builder(intent.votes);
  if (intent.certificates) builder.set_certs_builder(intent.certificates);
  if (donation !== undefined)
    builder.add_output(makeOutput(platformAddress, donation));

  const addInput = (u: C.TransactionUnspentOutput, isWallet: boolean) => {
    const output = u.output();
    const key = paymentAddress(output.address(), network);
    if (isWallet) {
      walletSigners.add(key.to_hex());
      if (offline && !sponsored) builder.add_required_signer(key);
    }
    builder.add_key_input(key, u.input(), output.amount());
  };
  const used = new Set<string>();
  const useInput = (u: C.TransactionUnspentOutput, isWallet: boolean) => {
    const ref = inputRef(u.input());
    if (used.has(ref)) return feeError('duplicate_transaction_input');
    used.add(ref);
    addInput(u, isWallet);
  };
  if (sponsored && donation !== undefined) {
    let total = 0n;
    for (const u of walletCandidates) {
      useInput(u, true);
      total += coin(u);
      if (total < donation) continue;
      if (total === donation) break;
      const change = makeOutput(walletAddress, total - donation);
      if (total - donation < minAda(change)) continue;
      builder.add_output(change);
      break;
    }
    if (
      total < donation ||
      (total > donation &&
        total - donation < minAda(makeOutput(walletAddress, total - donation)))
    ) {
      return feeError('wallet_funding_insufficient', 409);
    }
  }
  const feeInputs: string[] = [];
  const changeAddress = sponsored ? platformAddress : walletAddress;
  for (const u of sponsored ? platformCandidates : walletCandidates) {
    useInput(u, !sponsored);
    if (sponsored) feeInputs.push(inputRef(u.input()));
    // A failed change calculation can update fee state; clear it before adding another input.
    try {
      builder.add_change_if_needed(changeAddress);
    } catch {
      builder.set_min_fee(bn(0));
      continue;
    }
    // CSL serializes the whole transaction with one mock witness per distinct key.
    const size = builder.full_size();
    // The figures let a caller show how far over the limit a body is.
    const tooLarge = () =>
      feeError('voting_transaction_too_large', 422, {
        size,
        max: maxTxSize - (options.sizeMargin ?? 0),
      });
    if (size + (options.sizeMargin ?? 0) > maxTxSize) return tooLarge();
    let tx: C.FixedTransaction;
    try {
      tx = C.FixedTransaction.from_hex(builder.build_tx().to_hex());
    } catch {
      return tooLarge();
    }
    const voters = tx.body().voting_procedures()?.get_voters();
    if (
      intent.votes &&
      (voters?.len() !== 1 ||
        voterKey(voters.get(0), intent.role)?.to_hex() !== signer.to_hex())
    ) {
      return feeError('invalid_voting_intent');
    }
    if (intent.certificates && !updatesOnlyDrep(tx, signer))
      return feeError('invalid_voting_intent');
    return {
      mode,
      txHash: tx.transaction_hash().to_hex(),
      unsignedTx: tx.to_hex(),
      feeLovelace: tx.body().fee().to_str(),
      walletSigners: [...walletSigners],
      offlineSigner: offline ? signer.to_hex() : undefined,
      feeInputs,
      ttl,
      size,
      maxTxSize,
    };
  }
  return feeError(
    sponsored ? 'sponsorship_unavailable' : 'wallet_funding_insufficient',
    409,
  );
}

/** CIP-30 returns a witness set. Some wrappers return a full transaction instead. */
export function verifyWalletWitnesses(
  tx: C.FixedTransaction,
  expected: string[],
  walletCbor: string,
) {
  const hash = tx.transaction_hash();
  let witnesses: C.TransactionWitnessSet;
  try {
    witnesses = C.TransactionWitnessSet.from_hex(walletCbor);
  } catch {
    let returned: C.FixedTransaction;
    try {
      returned = C.FixedTransaction.from_hex(walletCbor);
    } catch {
      return feeError('invalid_wallet_witness');
    }
    if (returned.transaction_hash().to_hex() !== hash.to_hex())
      return feeError('transaction_body_changed');
    witnesses = returned.witness_set();
  }
  if (
    witnesses.native_scripts() ||
    witnesses.bootstraps() ||
    witnesses.plutus_scripts() ||
    witnesses.plutus_data() ||
    witnesses.redeemers()
  ) {
    return feeError('invalid_wallet_witness');
  }
  const keys = witnesses.vkeys();
  if (!keys || keys.len() !== expected.length)
    return feeError('invalid_wallet_witness');
  const remaining = new Set(expected);
  return Array.from({ length: keys.len() }, (_, i) => {
    const witness = keys.get(i);
    const key = witness.vkey().public_key();
    if (
      !remaining.delete(key.hash().to_hex()) ||
      !key.verify(hash.to_bytes(), witness.signature())
    )
      return feeError('invalid_wallet_witness');
    return witness;
  });
}
