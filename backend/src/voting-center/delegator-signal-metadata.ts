import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { blake2bHex } from 'blakejs';
import {
  CHOICES,
  DREP,
  COMMITTEE_MEMBER,
  STAKEHOLDER,
  type SurveyAssignment,
  type SurveyVoterRole,
} from '../action-surveys/action-surveys.contract';
import {
  anchor,
  bytes,
  CIP179_LABEL,
  int,
  list,
} from '../action-surveys/cip179-metadata';

export const PUBLIC_SIGNAL_NOTE_LIMIT = 5_000;

export interface NoteAnchor {
  uri: string;
  hash: string;
}

/** A single-choice response resolved from a server-selected survey, not client input. */
export type ResolvedStakeholderSignal = Pick<
  SurveyAssignment,
  'txHash' | 'index' | 'question'
> & {
  option: number;
  note?: NoteAnchor;
};

const cidPattern = '(?:Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{20,99})';
const cidFormat = new RegExp(`^${cidPattern}$`);
/** The IPFS anchor URI every CIP-179 response content anchor must match. */
export const IPFS_ANCHOR_URI = new RegExp(`^ipfs://${cidPattern}$`);

/** These are the exact bytes to upload and hash. Do not fetch and reserialize them. */
export function publicSignalNote(note: string): Buffer {
  if (
    note.length > PUBLIC_SIGNAL_NOTE_LIMIT * 2 ||
    !note.trim() ||
    [...note].length > PUBLIC_SIGNAL_NOTE_LIMIT
  ) {
    throw new RangeError('Invalid public signal note length');
  }
  return Buffer.from(
    JSON.stringify({ version: 1, kind: 'voting-center-public-note', note }),
  );
}

export function publicSignalNoteAnchor(
  cid: string,
  document: Buffer,
): NoteAnchor {
  if (!cidFormat.test(cid)) throw new TypeError('Invalid public note CID');
  return { uri: `ipfs://${cid}`, hash: blake2bHex(document, undefined, 32) };
}

function uint(value: number, max = 0x7fff_ffff) {
  if (!Number.isInteger(value) || value < 0 || value > max)
    throw new RangeError('Invalid CIP-179 response integer');
  return int(value);
}

function hexBytes(hex: string, length: number) {
  if (hex.length !== length * 2 || !/^[0-9a-f]+$/.test(hex))
    throw new TypeError('Invalid CIP-179 response hash');
  return bytes(hex);
}

function contentAnchor({ uri, hash }: NoteAnchor) {
  if (!IPFS_ANCHOR_URI.test(uri))
    throw new TypeError('Invalid public note URI');
  if (!/^[0-9a-f]{64}$/.test(hash))
    throw new TypeError('Invalid public note hash');
  return anchor(uri, hash);
}

/** CIP-179 v5, label 17. The fee builder must also require this stake key. */
export function stakeholderResponseMetadata(
  stakeKeyHash: C.Ed25519KeyHash,
  signals: readonly ResolvedStakeholderSignal[],
): C.GeneralTransactionMetadata {
  return cip179ResponseMetadata(STAKEHOLDER, stakeKeyHash, signals);
}

/** CIP-179 v5, label 17: single-choice responses for one credential in `role`. */
export function cip179ResponseMetadata(
  role: SurveyVoterRole,
  voter: C.Ed25519KeyHash | { scriptHash: C.ScriptHash },
  signals: readonly ResolvedStakeholderSignal[],
): C.GeneralTransactionMetadata {
  if (signals.length === 0) throw new RangeError('No responses to encode');
  const seen = new Set<string>();
  if ('scriptHash' in voter && role !== DREP && role !== COMMITTEE_MEMBER)
    throw new TypeError('Script responses require the DRep or committee role');
  const credential =
    'scriptHash' in voter
      ? list(uint(1), hexBytes(voter.scriptHash.to_hex(), 28))
      : list(uint(0), hexBytes(voter.to_hex(), 28));
  const responses = signals.map(({ txHash, index, question, option, note }) => {
    const ref = `${txHash}#${index}`;
    if (seen.has(ref)) throw new TypeError('Duplicate survey reference');
    seen.add(ref);
    const fields = C.MetadataMap.new();
    fields.insert_i32(0, uint(5));
    fields.insert_i32(1, list(hexBytes(txHash, 32), uint(index, 65535)));
    fields.insert_i32(2, uint(role));
    fields.insert_i32(3, credential);
    fields.insert_i32(
      4,
      list(list(uint(1), uint(question), uint(option, CHOICES.length - 1))),
    );
    if (note) fields.insert_i32(5, contentAnchor(note));
    return C.TransactionMetadatum.new_map(fields);
  });
  const metadata = C.GeneralTransactionMetadata.new();
  metadata.insert(CIP179_LABEL, list(uint(1), list(...responses)));
  return metadata;
}
