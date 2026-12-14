import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import {
  assertMetadataInteger,
  CIP179_CHUNK_BYTES,
  cip179AnswerItems,
  isCip179List,
  isCip179Map,
  type Cip179Answer,
  type Cip179Integer,
  type Cip179Metadatum,
} from './cip179-answers.contract';

export const CIP179_LABEL = C.BigNum.from_str('17');
const VERSION = 5;
const utf8 = new TextEncoder();

type Credential = readonly [type: 0 | 1, hash: string];
type SurveyRef = readonly [txHash: string, index: number];
type ContentAnchor = { uri: string; hash: string };
type Grid = readonly [
  min: Cip179Integer,
  max: Cip179Integer,
  step?: Cip179Integer,
];
type OptionsOrCount = readonly string[] | number;

export type Cip179Question = { prompt: string; required?: boolean } & (
  | { type: 0; method: ContentAnchor }
  | { type: 1; optionsOrCount: OptionsOrCount }
  | { type: 2 | 3; optionsOrCount: OptionsOrCount; min: number; max: number }
  | { type: 4; grid: Grid }
  | { type: 5; optionsOrCount: OptionsOrCount; budget: Cip179Integer }
  | {
      type: 6;
      optionsOrCount: OptionsOrCount;
      scale: Grid | OptionsOrCount;
      requireAll: boolean;
    }
);

export interface Cip179Definition {
  owner: Credential;
  title: string;
  description: string;
  roles: readonly number[];
  endEpoch: Cip179Integer;
  mode:
    | readonly [0]
    | readonly [
        1,
        chainHash: string,
        round: Cip179Integer,
        paddingSize: Cip179Integer,
      ];
  questions: readonly Cip179Question[];
  anchor?: ContentAnchor;
}

export interface Cip179Response {
  survey: SurveyRef;
  role: number;
  credential: Credential;
  answers: readonly Cip179Answer[] | { ciphertext: Uint8Array };
  rationale?: ContentAnchor;
}

type Payload = readonly [type: 0 | 1 | 2, items: readonly Cip179Metadatum[]];

function chunkText(value: string): string | string[] {
  if (utf8.encode(value).length <= CIP179_CHUNK_BYTES) return value;
  const chunks: string[] = [];
  let chunk = '';
  let size = 0;
  for (const point of value) {
    const bytes = utf8.encode(point).length;
    if (size + bytes > CIP179_CHUNK_BYTES) {
      chunks.push(chunk);
      chunk = '';
      size = 0;
    }
    chunk += point;
    size += bytes;
  }
  chunks.push(chunk);
  return chunks;
}

function chunkCiphertext(value: Uint8Array): Uint8Array | Uint8Array[] {
  if (value.length === 0) throw new RangeError('Empty CIP-179 ciphertext');
  if (value.length <= CIP179_CHUNK_BYTES) return value;
  const chunks: Uint8Array[] = [];
  for (let i = 0; i < value.length; i += CIP179_CHUNK_BYTES)
    chunks.push(value.subarray(i, i + CIP179_CHUNK_BYTES));
  return chunks;
}

function hashBytes(hex: string, length: number): Uint8Array {
  if (hex.length !== length * 2 || !/^[0-9a-f]+$/.test(hex))
    throw new TypeError('Invalid CIP-179 hash');
  return Buffer.from(hex, 'hex');
}

function anchor({ uri, hash }: ContentAnchor): Cip179Metadatum {
  return [chunkText(uri), hashBytes(hash, 32)];
}

function credential([type, hash]: Credential): Cip179Metadatum {
  return [type, hashBytes(hash, 28)];
}

function surveyRef([txHash, index]: SurveyRef): Cip179Metadatum {
  if (!Number.isInteger(index) || index < 0 || index > 65535)
    throw new RangeError('Invalid CIP-179 survey index');
  return [hashBytes(txHash, 32), index];
}

function encodeQuestion(question: Cip179Question): Cip179Metadatum {
  const fields: Cip179Metadatum[] = [question.type, chunkText(question.prompt)];
  switch (question.type) {
    case 0:
      fields.push(anchor(question.method));
      break;
    case 1:
      fields.push(question.optionsOrCount);
      break;
    case 2:
    case 3:
      fields.push(question.optionsOrCount, question.min, question.max);
      break;
    case 4:
      fields.push(question.grid);
      break;
    case 5:
      fields.push(question.optionsOrCount, question.budget);
      break;
    case 6:
      fields.push(
        question.optionsOrCount,
        question.scale,
        Number(question.requireAll),
      );
      break;
    default:
      throw new TypeError('Unknown CIP-179 question type');
  }
  if (question.required) fields.push(1);
  return fields;
}

/** These builders encode validated survey data, not authoring or ledger validation. */
export function definitionPayload(
  definitions: readonly Cip179Definition[],
): Payload {
  return [
    0,
    definitions.map((definition) => {
      const { owner, title, description, roles, endEpoch, mode, questions } =
        definition;
      const fields = new Map<number, Cip179Metadatum>([
        [0, VERSION],
        [1, credential(owner)],
        [2, chunkText(title)],
        [3, chunkText(description)],
        [4, roles],
        [5, endEpoch],
        [
          6,
          mode[0] === 0 ? [0] : [1, hashBytes(mode[1], 32), mode[2], mode[3]],
        ],
        [7, questions.map(encodeQuestion)],
      ]);
      if (definition.anchor) fields.set(8, anchor(definition.anchor));
      return fields;
    }),
  ];
}

export function responsePayload(responses: readonly Cip179Response[]): Payload {
  return [
    1,
    responses.map(({ survey, role, credential: voter, answers, rationale }) => {
      const fields = new Map<number, Cip179Metadatum>([
        [0, VERSION],
        [1, surveyRef(survey)],
        [2, role],
        [3, credential(voter)],
        [
          4,
          'ciphertext' in answers
            ? chunkCiphertext(answers.ciphertext)
            : cip179AnswerItems(answers),
        ],
      ]);
      if (rationale) fields.set(5, anchor(rationale));
      return fields;
    }),
  ];
}

export function cancellationPayload(surveys: readonly SurveyRef[]): Payload {
  return [2, surveys.map(surveyRef)];
}

function metadatum(value: Cip179Metadatum): C.TransactionMetadatum {
  if (typeof value === 'number' || typeof value === 'bigint') {
    assertMetadataInteger(value);
    return C.TransactionMetadatum.new_int(C.Int.from_str(String(value)));
  }
  if (typeof value === 'string') return C.TransactionMetadatum.new_text(value);
  if (value instanceof Uint8Array)
    return C.TransactionMetadatum.new_bytes(value);
  if (isCip179List(value)) {
    const list = C.MetadataList.new();
    for (const item of value) list.add(metadatum(item));
    return C.TransactionMetadatum.new_list(list);
  }
  if (isCip179Map(value)) {
    const map = C.MetadataMap.new();
    const entries = Array.from(value, ([key, item]) => {
      const encodedKey = metadatum(key);
      return {
        key: encodedKey,
        bytes: encodedKey.to_bytes(),
        item: metadatum(item),
      };
    }).sort((a, b) => Buffer.compare(a.bytes, b.bytes));
    for (let i = 0; i < entries.length; i++) {
      const { key, bytes, item } = entries[i];
      if (i > 0 && Buffer.compare(bytes, entries[i - 1].bytes) === 0)
        throw new TypeError('Duplicate CIP-179 CBOR map key');
      map.insert(key, item);
    }
    return C.TransactionMetadatum.new_map(map);
  }
  throw new TypeError('Invalid CIP-179 metadatum');
}

/** The canonical CBOR of one label 17 value, as a sealed plaintext carries it. */
export function encodeCip179Value(value: Cip179Metadatum): Uint8Array {
  return metadatum(value).to_bytes();
}

/** Serialize wire values without rewriting explicit fields or chunk boundaries. */
export function encodeCip179Payload(payload: Payload): C.TransactionMetadatum {
  if (payload[1].length === 0) throw new RangeError('Empty CIP-179 payload');
  return metadatum(payload);
}

export function encodeCip179Metadata(
  payload: Payload,
): C.GeneralTransactionMetadata {
  const metadata = C.GeneralTransactionMetadata.new();
  metadata.insert(CIP179_LABEL, encodeCip179Payload(payload));
  return metadata;
}
