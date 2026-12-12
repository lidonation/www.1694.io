import {
  Address,
  BigNum,
  FixedTransaction,
  MetadataJsonSchema,
  RewardAddress,
  Transaction,
  decode_metadatum_to_json_str,
} from '@emurgo/cardano-serialization-lib-nodejs';

/**
 * #520: what a script address's transaction must show before a wallet link is
 * made (spec 17 section 8.4). Only the four kinds #519 proved on Preview are
 * accepted; anything else is "the credential did not have to authorise it".
 */
export type ProofKind =
  'withdrawal' | 'vote_delegation' | 'deregistration' | 'registration';
export type Refusal =
  'not_authorised' | 'before_challenge' | 'after_expiry' | 'metadata_differs';
export type ScriptType = 'timelock' | 'plutusV1' | 'plutusV2' | 'plutusV3';
export type AddressKind = 'native_script' | 'plutus_script' | 'unknown_script';

export interface OpenChallenge {
  id: string;
  entityId: string;
  network: 'mainnet' | 'preview';
  actionRef: string;
  stakeAddress: string;
  addressKind: AddressKind;
  nonce: string;
  issuedAt: Date;
  expiresAt: Date;
}
/** The gateway's `GET /txs/{hash}`, Blockfrost-compatible. */
export interface TransactionDetail {
  hash: string;
  block: string;
  blockHeight: number;
  blockTime: Date;
  index: number | null;
  validContract: boolean;
}
export interface Inspection {
  /** Body operations of the four accepted kinds on the return credential. */
  kinds: ProofKind[];
  /** A native script witness whose hash is the return credential. */
  nativeWitness: boolean;
  /** Phase-2 validity: an invalid transaction applies no certificate or withdrawal. */
  valid: boolean;
  /** Label 1694 as plain JSON, or undefined when absent or not plain text/ints/lists/maps. */
  metadata: unknown;
}

export const LINK_LABEL = '1694';
export const FOUND_PROOF_RECORD = 'Wallet linked by transaction';

/**
 * Successor blocks, not counting the including block, before a proof is used.
 * Preview: 432, approved 6 December 2026 (#519). Mainnet: none until set, so no
 * link is made there. The backend's `transactionConfirmations` is the same rule.
 */
export function transactionConfirmations(
  network: 'mainnet' | 'preview',
  mainnetSetting?: string,
): number | null {
  if (network === 'preview') return 432;
  const value = mainnetSetting?.trim();
  return value && /^[1-9][0-9]{0,5}$/.test(value) ? Number(value) : null;
}

/** The script hash of a script reward address on this network, else null. */
export function scriptCredential(
  stakeAddress: string,
  network: 'mainnet' | 'preview',
): string | null {
  try {
    const address = Address.from_bech32(stakeAddress);
    const reward = RewardAddress.from_address(address);
    if (!reward || address.network_id() !== (network === 'mainnet' ? 1 : 0))
      return null;
    return reward.payment_cred().to_scripthash()?.to_hex() ?? null;
  } catch {
    return null;
  }
}

type Detailed =
  | { string: string }
  | { int: number }
  | { bytes: string }
  | { list: Detailed[] }
  | { map: { k: Detailed; v: Detailed }[] };

/** Strict: text keys only, no bytes, no duplicate keys, safe integers. */
function plain(value: Detailed): unknown {
  if ('string' in value) return value.string;
  if ('int' in value) {
    if (!Number.isSafeInteger(value.int)) throw new Error('int');
    return value.int;
  }
  if ('list' in value) return value.list.map(plain);
  if ('map' in value) {
    const out: Record<string, unknown> = Object.create(null);
    for (const { k, v } of value.map) {
      if (!('string' in k) || Object.hasOwn(out, k.string))
        throw new Error('key');
      out[k.string] = plain(v);
    }
    return out;
  }
  throw new Error('bytes');
}

/** Exactly the three keys of spec 17 section 8.4, never the DRep claim's text value. */
export function metadataMatches(actual: unknown, c: OpenChallenge): boolean {
  if (!actual || typeof actual !== 'object' || Array.isArray(actual))
    return false;
  const value = actual as Record<string, unknown>;
  const [hash, index] = c.actionRef.split('#');
  return (
    Object.keys(value).sort().join() === 'action,entity,nonce' &&
    value.entity === c.entityId &&
    value.nonce === c.nonce &&
    Array.isArray(value.action) &&
    value.action.length === 2 &&
    value.action[0] === hash &&
    value.action[1] === Number(index)
  );
}

/**
 * Reads the full transaction CBOR. Returns null when it is not the transaction
 * asked for: then there is no evidence, and nothing is decided.
 */
export function inspect(
  cborHex: string,
  txHash: string,
  scriptHash: string,
): Inspection | null {
  let tx: Transaction;
  try {
    if (
      FixedTransaction.from_hex(cborHex).transaction_hash().to_hex() !== txHash
    )
      return null;
    tx = Transaction.from_hex(cborHex);
  } catch {
    return null;
  }
  const body = tx.body();
  const kinds: ProofKind[] = [];
  const withdrawals = body.withdrawals();
  const accounts = withdrawals?.keys();
  for (let i = 0; accounts && i < accounts.len(); i++)
    if (accounts.get(i).payment_cred().to_scripthash()?.to_hex() === scriptHash)
      kinds.push('withdrawal');
  const certs = body.certs();
  for (let i = 0; certs && i < certs.len(); i++) {
    const cert = certs.get(i);
    const vote = cert.as_vote_delegation();
    const reg = cert.as_stake_registration();
    const dereg = cert.as_stake_deregistration();
    const ours = (credential?: {
      to_scripthash(): { to_hex(): string } | undefined;
    }) => credential?.to_scripthash()?.to_hex() === scriptHash;
    if (vote && ours(vote.stake_credential())) kinds.push('vote_delegation');
    // Only the Conway certificates that carry the deposit: the legacy registration
    // (tag 0) needs no witness, and legacy deregistration was not proved on Preview.
    if (reg && reg.coin() !== undefined && ours(reg.stake_credential()))
      kinds.push('registration');
    if (dereg && dereg.coin() !== undefined && ours(dereg.stake_credential()))
      kinds.push('deregistration');
  }
  const natives = tx.witness_set().native_scripts();
  let nativeWitness = false;
  for (let i = 0; natives && i < natives.len(); i++)
    if (natives.get(i).hash().to_hex() === scriptHash) nativeWitness = true;
  let metadata: unknown;
  try {
    const value = tx
      .auxiliary_data()
      ?.metadata()
      ?.get(BigNum.from_str(LINK_LABEL));
    metadata = value
      ? plain(
          JSON.parse(
            decode_metadatum_to_json_str(
              value,
              MetadataJsonSchema.DetailedSchema,
            ),
          ) as Detailed,
        )
      : undefined;
  } catch {
    metadata = undefined;
  }
  return { kinds, nativeWitness, valid: tx.is_valid(), metadata };
}

/** The script that authorised it, as far as the transaction itself shows. */
export function scriptTypeFor(
  kind: AddressKind,
  inspection: Inspection,
  onChainType: string | null,
): ScriptType | null {
  if (inspection.nativeWitness)
    return kind === 'plutus_script' ? null : 'timelock';
  // A native credential is accepted only with its witness, as #519 proved.
  if (kind === 'native_script') return null;
  return onChainType === 'plutusV1' ||
    onChainType === 'plutusV2' ||
    onChainType === 'plutusV3'
    ? onChainType
    : null;
}

export type Verdict =
  { found: { kind: ProofKind; scriptType: ScriptType } } | { refused: Refusal };

/** The three steps the page shows: the metadata and the window, then who authorised it. */
export function judge(
  challenge: OpenChallenge,
  detail: TransactionDetail,
  inspection: Inspection,
  scriptType: ScriptType | null,
): Verdict {
  if (!metadataMatches(inspection.metadata, challenge))
    return { refused: 'metadata_differs' };
  if (detail.blockTime.getTime() < challenge.issuedAt.getTime())
    return { refused: 'before_challenge' };
  if (detail.blockTime.getTime() > challenge.expiresAt.getTime())
    return { refused: 'after_expiry' };
  if (
    !inspection.valid ||
    !detail.validContract ||
    !inspection.kinds.length ||
    !scriptType
  )
    return { refused: 'not_authorised' };
  return { found: { kind: inspection.kinds[0], scriptType } };
}
