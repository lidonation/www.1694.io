import { Cbor, CborMap, metadatumJson, toHex } from './cbor';

/** CIP-179 metadata label and the only schema version this indexer reads. */
export const CIP179_LABEL = 17;
export const CIP179_VERSION = 5;

export const ROLE = {
  DREP: 0,
  SPO: 1,
  CC: 2,
  STAKEHOLDER: 3,
  KEYHOLDER: 4,
} as const;
export type Role = (typeof ROLE)[keyof typeof ROLE];

export interface Credential {
  kind: 0 | 1; // 0 key hash, 1 script hash
  hash: string;
}
export interface ContentAnchor {
  url: string;
  hash: string;
}
export interface SurveyRef {
  txHash: string;
  index: number;
}
export type RatingScale =
  | { kind: 'numeric'; min: bigint; max: bigint; step: bigint | null }
  | { kind: 'labels'; labels: string[] }
  | { kind: 'count'; count: number };

interface QuestionBase {
  prompt: string;
  required: boolean;
}
interface OptionBearing extends QuestionBase {
  /** Inline labels, or null when the definition gives only a count. */
  options: string[] | null;
  optionCount: number;
}
export type Question =
  | (QuestionBase & { tag: 0; method: ContentAnchor })
  | (OptionBearing & { tag: 1 })
  | (OptionBearing & { tag: 2; minSelections: number; maxSelections: number })
  | (OptionBearing & { tag: 3; minRanked: number; maxRanked: number })
  | (QuestionBase & { tag: 4; min: bigint; max: bigint; step: bigint | null })
  | (OptionBearing & { tag: 5; budget: bigint })
  | (OptionBearing & { tag: 6; scale: RatingScale; requireAll: boolean });

export type SubmissionMode =
  | { mode: 0 }
  | { mode: 1; chainHash: string; round: bigint; paddingSize: bigint };

export interface Definition {
  specVersion: number;
  owner: Credential;
  title: string;
  description: string;
  eligibleRoles: number[];
  endEpoch: number;
  submission: SubmissionMode;
  questions: Question[];
  contentAnchor: ContentAnchor | null;
}

export type Answer =
  | { tag: 0; question: number; value: unknown }
  | { tag: 1; question: number; option: number }
  | { tag: 2; question: number; options: number[] }
  | { tag: 3; question: number; ranking: number[] }
  | { tag: 4; question: number; value: bigint }
  | { tag: 5; question: number; points: [number, bigint][] }
  | { tag: 6; question: number; ratings: [number, bigint][] };

export interface Response {
  specVersion: number;
  surveyRef: SurveyRef;
  role: number;
  credential: Credential;
  /** Plaintext answers (public survey) or null when the answers are sealed. */
  answers: Answer[] | null;
  sealed: string | null;
  rationale: ContentAnchor | null;
}

/** One decoded item, or why it could not be read. */
export interface Decoded<T> {
  ok: boolean;
  value: T | null;
  reason: 'malformed' | 'unsupported_version' | null;
  /** The declared version, when it is not the one this indexer reads. */
  version?: number;
}
const decodedOk = <T>(value: T): Decoded<T> => ({
  ok: true,
  value,
  reason: null,
});
const decodedFail = <T>(
  reason: Decoded<T>['reason'],
  version?: number,
): Decoded<T> =>
  version === undefined
    ? { ok: false, value: null, reason }
    : { ok: false, value: null, reason, version };

export type Payload =
  | { tag: 0; items: Decoded<Definition>[] }
  | { tag: 1; items: Decoded<Response>[] }
  | { tag: 2; items: Decoded<SurveyRef>[] };

class Malformed extends Error {}
const fail = (why: string): never => {
  throw new Malformed(why);
};

const MAX_UINT16 = 0xffff;

function uint(v: Cbor | undefined): bigint {
  return typeof v === 'bigint' && v >= 0n ? v : fail('uint');
}
function int(v: Cbor | undefined): bigint {
  return typeof v === 'bigint' ? v : fail('int');
}
/** Indices, counts, epochs and versions: anything above a PostgreSQL integer is not honest. */
const MAX_SMALL = 0x7fffffffn;
function small(v: Cbor | undefined): number {
  const n = uint(v);
  return n <= MAX_SMALL ? Number(n) : fail('too large');
}
function positive(v: Cbor | undefined): number {
  const n = small(v);
  return n > 0 ? n : fail('pos_uint');
}
function bytes(v: Cbor | undefined, size?: number): Uint8Array {
  if (!(v instanceof Uint8Array)) return fail('bytes');
  return size === undefined || v.length === size ? v : fail('size');
}
function list(v: Cbor | undefined, min = 0): Cbor[] {
  if (!Array.isArray(v) || v.length < min) return fail('array');
  return v;
}
function text(v: Cbor | undefined): string {
  return typeof v === 'string' ? v : fail('text');
}
/** A single string, or a non-empty array of strings joined in order. */
function chunkedText(v: Cbor | undefined): string {
  if (typeof v === 'string') return v;
  return list(v, 1).map(text).join('');
}
function chunkedBytes(v: Cbor | undefined): string {
  if (v instanceof Uint8Array) return toHex(v);
  return list(v, 1)
    .map((b) => toHex(bytes(b)))
    .join('');
}
function flag(v: Cbor | undefined): boolean {
  if (v === undefined) return false;
  const n = uint(v);
  return n <= 1n ? n === 1n : fail('flag');
}
function credential(v: Cbor | undefined): Credential {
  const [kind, hash, ...rest] = list(v);
  if (rest.length) fail('credential length');
  const k = uint(kind);
  if (k > 1n) fail('credential kind');
  return { kind: Number(k) as 0 | 1, hash: toHex(bytes(hash, 28)) };
}
function anchor(v: Cbor | undefined): ContentAnchor {
  const items = list(v);
  if (items.length !== 2) fail('anchor length');
  return { url: chunkedText(items[0]), hash: toHex(bytes(items[1], 32)) };
}
export function surveyRef(v: Cbor | undefined): SurveyRef {
  const items = list(v);
  if (items.length !== 2) fail('survey_ref length');
  const index = small(items[1]);
  if (index > MAX_UINT16) fail('survey_ref index');
  return { txHash: toHex(bytes(items[0], 32)), index };
}
function optionsOrCount(v: Cbor | undefined) {
  if (Array.isArray(v)) {
    if (v.length < 2) fail('options');
    const options = v.map(text);
    return { options, optionCount: options.length };
  }
  const count = small(v);
  return count >= 2 ? { options: null, optionCount: count } : fail('count');
}
function numeric(v: Cbor | undefined) {
  const items = list(v);
  if (items.length < 2 || items.length > 3) fail('numeric_constraints');
  const step = items.length === 3 ? BigInt(positive(items[2])) : null;
  return { min: int(items[0]), max: int(items[1]), step };
}
/** Positional fields of fixed length, then an optional trailing flag. */
function fields(items: Cbor[], fixed: number): boolean {
  if (items.length !== fixed && items.length !== fixed + 1)
    fail('question length');
  return flag(items[fixed]);
}

function question(v: Cbor): Question {
  const items = list(v, 1);
  const tag = small(items[0]);
  const prompt = chunkedText(items[1]);
  switch (tag) {
    case 0:
      return {
        tag,
        prompt,
        method: anchor(items[2]),
        required: fields(items, 3),
      };
    case 1:
      return {
        tag,
        prompt,
        ...optionsOrCount(items[2]),
        required: fields(items, 3),
      };
    case 2:
      return {
        tag,
        prompt,
        ...optionsOrCount(items[2]),
        minSelections: small(items[3]),
        maxSelections: positive(items[4]),
        required: fields(items, 5),
      };
    case 3:
      return {
        tag,
        prompt,
        ...optionsOrCount(items[2]),
        minRanked: positive(items[3]),
        maxRanked: positive(items[4]),
        required: fields(items, 5),
      };
    case 4:
      return { tag, prompt, ...numeric(items[2]), required: fields(items, 3) };
    case 5:
      return {
        tag,
        prompt,
        ...optionsOrCount(items[2]),
        budget: BigInt(positive(items[3])),
        required: fields(items, 4),
      };
    case 6: {
      const scaleValue = items[3];
      let scale: RatingScale;
      if (
        Array.isArray(scaleValue) &&
        scaleValue.every((s) => typeof s === 'string')
      )
        scale = {
          kind: 'labels',
          labels: scaleValue.length >= 2 ? scaleValue : fail('labels'),
        };
      else if (Array.isArray(scaleValue))
        scale = { kind: 'numeric', ...numeric(scaleValue) };
      else {
        const count = small(scaleValue);
        scale = count >= 2 ? { kind: 'count', count } : fail('level count');
      }
      if (items[4] === undefined) fail('require_all');
      return {
        tag,
        prompt,
        ...optionsOrCount(items[2]),
        scale,
        requireAll: flag(items[4]),
        required: fields(items, 5),
      };
    }
    default:
      return fail('question tag');
  }
}

function submission(v: Cbor | undefined): SubmissionMode {
  const items = list(v, 1);
  const mode = small(items[0]);
  if (mode === 0 && items.length === 1) return { mode: 0 };
  if (mode === 1 && items.length === 4)
    return {
      mode: 1,
      chainHash: toHex(bytes(items[1], 32)),
      round: BigInt(positive(items[2])),
      paddingSize: BigInt(positive(items[3])),
    };
  return fail('submission_mode');
}

function map(v: Cbor | undefined, required: number) {
  if (!(v instanceof CborMap)) return fail('map');
  const keys = v.intKeys() ?? fail('map keys');
  // Deterministic encoding: ascending integer keys without duplicates.
  for (let i = 1; i < keys.length; i++)
    if (keys[i] <= keys[i - 1]) fail('map key order');
  for (let k = 0; k < required; k++) if (v.get(k) === undefined) fail('key');
  return v;
}

/** The version a map declares, read before the rest so other versions are not misread. */
function version(v: Cbor): number | null {
  if (!(v instanceof CborMap)) return null;
  const raw = v.get(0);
  return typeof raw === 'bigint' && raw >= 0n && raw <= MAX_SMALL
    ? Number(raw)
    : null;
}

function decodeItem<T>(
  v: Cbor,
  read: (v: Cbor) => T,
  versioned: boolean,
): Decoded<T> {
  if (versioned) {
    const declared = version(v);
    if (declared !== null && declared !== CIP179_VERSION)
      return decodedFail('unsupported_version', declared);
  }
  try {
    return decodedOk(read(v));
  } catch (e) {
    if (e instanceof Malformed) return decodedFail('malformed');
    throw e;
  }
}

export function definition(v: Cbor): Definition {
  const m = map(v, 8);
  const anchorValue = m.get(8);
  return {
    specVersion: small(m.get(0)),
    owner: credential(m.get(1)),
    title: chunkedText(m.get(2)),
    description: chunkedText(m.get(3)),
    eligibleRoles: list(m.get(4), 1).map(small),
    endEpoch: small(m.get(5)),
    submission: submission(m.get(6)),
    questions: list(m.get(7), 1).map(question),
    contentAnchor: anchorValue === undefined ? null : anchor(anchorValue),
  };
}

function pairs(v: Cbor | undefined, min: number): [number, bigint][] {
  return list(v, min).map((p) => {
    const items = list(p);
    if (items.length !== 2) fail('pair');
    return [small(items[0]), int(items[1])];
  });
}

function answer(v: Cbor): Answer {
  const items = list(v);
  if (items.length !== 3) fail('answer length');
  const tag = small(items[0]);
  const question = small(items[1]);
  const value = items[2];
  switch (tag) {
    case 0:
      return { tag, question, value: metadatumJson(value) };
    case 1:
      return { tag, question, option: small(value) };
    case 2:
      return { tag, question, options: list(value).map(small) };
    case 3:
      return { tag, question, ranking: list(value, 1).map(small) };
    case 4:
      return { tag, question, value: int(value) };
    case 5:
      return {
        tag,
        question,
        points: pairs(value, 1).map(([o, p]) =>
          p >= 0n ? ([o, p] as [number, bigint]) : fail('negative points'),
        ),
      };
    case 6:
      return { tag, question, ratings: pairs(value, 1) };
    default:
      return fail('answer tag');
  }
}

export function response(v: Cbor): Response {
  const m = map(v, 5);
  const raw = m.get(4);
  const plaintext =
    Array.isArray(raw) && raw.length > 0 && Array.isArray(raw[0]);
  const rationale = m.get(5);
  return {
    specVersion: small(m.get(0)),
    surveyRef: surveyRef(m.get(1)),
    role: small(m.get(2)),
    credential: credential(m.get(3)),
    answers: plaintext ? list(raw, 1).map(answer) : null,
    sealed: plaintext ? null : chunkedBytes(raw),
    rationale: rationale === undefined ? null : anchor(rationale),
  };
}

/**
 * Decodes a label 17 metadatum. Throws only when the outer `[tag, [+ item]]`
 * shape is wrong; each item carries its own decode result.
 */
export function decodePayload(v: Cbor): Payload {
  try {
    const items = list(v);
    if (items.length !== 2) fail('payload length');
    const tag = small(items[0]);
    const entries = list(items[1], 1);
    if (tag === 0)
      return {
        tag,
        items: entries.map((e) => decodeItem(e, definition, true)),
      };
    if (tag === 1)
      return { tag, items: entries.map((e) => decodeItem(e, response, true)) };
    if (tag === 2)
      return {
        tag,
        items: entries.map((e) => decodeItem(e, surveyRef, false)),
      };
    return fail('payload tag');
  } catch (e) {
    if (e instanceof Malformed) throw new PayloadError(e.message);
    throw e;
  }
}

export class PayloadError extends Error {}

/** A JSON form for storage: bigints that fit become numbers, others strings; text is made storable. */
export function storable(value: unknown): unknown {
  if (typeof value === 'bigint')
    return Number.isSafeInteger(Number(value))
      ? Number(value)
      : value.toString();
  if (typeof value === 'string') return pgText(value);
  if (Array.isArray(value)) return value.map(storable);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [pgText(k), storable(v)]),
    );
  return value;
}

/**
 * PostgreSQL text and jsonb cannot hold U+0000, which CBOR text may carry. The
 * raw CBOR stays in cip179_payloads; stored copies show U+FFFD instead.
 */
export function pgText(value: string): string;
export function pgText(value: string | null | undefined): string | null;
export function pgText(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return value.replaceAll('\u0000', '\uFFFD');
}

/** Note-key announcement format version this indexer reads (#578). */
export const NOTE_KEY_VERSION = 1;

export interface NoteKeyAnnouncement {
  formatVersion: number;
  credential: Credential;
  /** X25519 public key, hex. */
  publicKey: string;
  keyVersion: number;
}

/**
 * `{0: format_version, 1: credential, 2: bytes .size 32, 3: key_version}` under
 * the note-key label; one announcement per transaction.
 */
export function decodeNoteKey(v: Cbor): Decoded<NoteKeyAnnouncement> {
  const declared = version(v);
  if (declared !== null && declared !== NOTE_KEY_VERSION)
    return decodedFail('unsupported_version', declared);
  try {
    const m = map(v, 4);
    return decodedOk({
      formatVersion: small(m.get(0)),
      credential: credential(m.get(1)),
      publicKey: toHex(bytes(m.get(2), 32)),
      keyVersion: positive(m.get(3)),
    });
  } catch (e) {
    if (e instanceof Malformed) return decodedFail('malformed');
    throw e;
  }
}
