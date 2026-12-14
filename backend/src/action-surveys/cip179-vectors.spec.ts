import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import type { Cip179Answer, Cip179Metadatum } from './cip179-answers.contract';
import {
  cancellationPayload,
  CIP179_LABEL,
  definitionPayload,
  encodeCip179Metadata,
  encodeCip179Payload,
  responsePayload,
  type Cip179Definition,
  type Cip179Response,
} from './cip179-metadata';

type ChunkedText = string | string[];
type Anchor = [ChunkedText, string];
type JsonValue = number | string | JsonValue[] | { [key: string]: JsonValue };
type Grid = [number, number, number?];
type Options = number | string[];
type Flag = 0 | 1;
type Question =
  | [0, ChunkedText, Anchor, Flag?]
  | [1, ChunkedText, Options, Flag?]
  | [2 | 3, ChunkedText, Options, number, number, Flag?]
  | [4, ChunkedText, Grid, Flag?]
  | [5, ChunkedText, Options, number, Flag?]
  | [6, ChunkedText, Options, Grid | Options, Flag, Flag?];
type Definition = {
  0: number;
  1: Cip179Definition['owner'];
  2: ChunkedText;
  3: ChunkedText;
  4: number[];
  5: number;
  6: Cip179Definition['mode'];
  7: Question[];
  8?: Anchor;
};
type Answer =
  | [0, number, JsonValue]
  | [1 | 4, number, number]
  | [2 | 3, number, number[]]
  | [5 | 6, number, [number, number][]];
type Response = {
  0: number;
  1: Cip179Response['survey'];
  2: number;
  3: Cip179Response['credential'];
  4: Answer[] | string | string[];
  5?: Anchor;
};
type Payload =
  [0, Definition[]] | [1, Response[]] | [2, Cip179Response['survey'][]];
type Vector = {
  label: string;
  payloadJson: { 17: Payload };
  metadataCborHex: string;
  payloadCborHex: string;
};

// The pinned spec fixture uses CIP JSON: schema-known byte strings are hex,
// and its custom roadmap schema uses a map with text keys and no byte values.
const vectors = JSON.parse(
  readFileSync(
    resolve(
      __dirname,
      '../../../docs/specs/ui-ux/assets/26-survey-vectors/vectors.json',
    ),
    'utf8',
  ),
) as {
  sets: { id: string; transactions: Vector[] }[];
  sealed: { id: string; transactions: Vector[] };
  invalid: { id: string; transaction: Vector }[];
};

const unchunk = (value: ChunkedText) =>
  typeof value === 'string' ? value : value.join('');
const anchor = ([uri, hash]: Anchor) => ({ uri: unchunk(uri), hash });

function questionFromJson(
  question: Question,
): Cip179Definition['questions'][number] {
  const [type, text] = question;
  const prompt = unchunk(text);
  switch (type) {
    case 0:
      return {
        type,
        prompt,
        method: anchor(question[2]),
        required: question[3] === 1,
      };
    case 1:
      return {
        type,
        prompt,
        optionsOrCount: question[2],
        required: question[3] === 1,
      };
    case 2:
    case 3:
      return {
        type,
        prompt,
        optionsOrCount: question[2],
        min: question[3],
        max: question[4],
        required: question[5] === 1,
      };
    case 4:
      return { type, prompt, grid: question[2], required: question[3] === 1 };
    case 5:
      return {
        type,
        prompt,
        optionsOrCount: question[2],
        budget: question[3],
        required: question[4] === 1,
      };
    case 6:
      return {
        type,
        prompt,
        optionsOrCount: question[2],
        scale: question[3],
        requireAll: question[4] === 1,
        required: question[5] === 1,
      };
  }
}

function customFromJson(value: JsonValue): Cip179Metadatum {
  if (Array.isArray(value)) return value.map(customFromJson);
  if (typeof value !== 'object') return value;
  return new Map(
    Object.entries(value).map(([key, item]) => [key, customFromJson(item)]),
  );
}

function answerFromJson(answer: Answer): Cip179Answer {
  const [type, question] = answer;
  switch (type) {
    case 0:
      return { type, question, value: customFromJson(answer[2]) };
    case 1:
      return { type, question, option: answer[2] };
    case 2:
    case 3:
      return { type, question, options: answer[2] };
    case 4:
      return { type, question, value: answer[2] };
    case 5:
    case 6:
      return { type, question, pairs: answer[2] };
  }
}

function vectorPayload([type, items]: Payload) {
  if (type === 2) return cancellationPayload(items);
  if (type === 1)
    return responsePayload(
      items.map((item) => {
        const value = item[4];
        let answers: Cip179Response['answers'];
        if (typeof value === 'string') {
          answers = { ciphertext: Buffer.from(value, 'hex') };
        } else if (typeof value[0] === 'string') {
          answers = {
            ciphertext: Buffer.from((value as string[]).join(''), 'hex'),
          };
        } else {
          answers = (value as Answer[]).map(answerFromJson);
        }
        return {
          survey: item[1],
          role: item[2],
          credential: item[3],
          answers,
          rationale: item[5] && anchor(item[5]),
        };
      }),
    );
  const canonical = definitionPayload(
    items.map((item) => ({
      owner: item[1],
      title: unchunk(item[2]),
      description: unchunk(item[3]),
      roles: item[4],
      endEpoch: item[5],
      mode: item[6],
      questions: item[7].map(questionFromJson),
      anchor: item[8] && anchor(item[8]),
    })),
  );
  // Historical vectors include a tolerated explicit false. Verify the writer
  // omits it, then use the wire encoder to reproduce that historical byte.
  const baseLength = [3, 3, 5, 5, 3, 4, 5];
  canonical[1].forEach((value, i) => {
    const definitions = value as Map<number, Cip179Metadatum[][]>;
    const questions = definitions.get(7);
    items[i][7].forEach((question, j) => {
      const length = baseLength[question[0]];
      if (question[length] === 0) {
        expect(questions[j]).toHaveLength(length);
        questions[j].push(0);
      }
    });
  });
  return canonical;
}

function toVectorJson(value: C.TransactionMetadatum): JsonValue {
  switch (value.kind()) {
    case C.TransactionMetadatumKind.MetadataMap: {
      const map = value.as_map();
      const keys = map.keys();
      return Object.fromEntries(
        Array.from({ length: keys.len() }, (_, i) => {
          const key = keys.get(i);
          const jsonKey = toVectorJson(key);
          if (typeof jsonKey !== 'string' && typeof jsonKey !== 'number')
            throw new TypeError(
              'Expected a scalar map key in the pinned vector',
            );
          return [String(jsonKey), toVectorJson(map.get(key))];
        }),
      );
    }
    case C.TransactionMetadatumKind.MetadataList: {
      const list = value.as_list();
      return Array.from({ length: list.len() }, (_, i) =>
        toVectorJson(list.get(i)),
      );
    }
    case C.TransactionMetadatumKind.Int:
      return Number(value.as_int().to_str());
    case C.TransactionMetadatumKind.Text:
      return value.as_text();
    case C.TransactionMetadatumKind.Bytes:
      return Buffer.from(value.as_bytes()).toString('hex');
  }
}

const cases = [
  ...[...vectors.sets, vectors.sealed].flatMap(({ id, transactions }) =>
    transactions.map((tx) => [`${id}/${tx.label}`, tx] as const),
  ),
  ...vectors.invalid.map(
    ({ id, transaction }) => [`invalid/${id}`, transaction] as const,
  ),
];
test.each(cases)(
  '%s round-trips the pinned CIP-179 vector',
  (_name, vector) => {
    const payload = vectorPayload(vector.payloadJson[17]);
    expect(encodeCip179Payload(payload).to_hex()).toBe(vector.payloadCborHex);
    expect(encodeCip179Metadata(payload).to_hex()).toBe(vector.metadataCborHex);
    const decoded = C.TransactionMetadatum.from_hex(vector.payloadCborHex);
    expect(toVectorJson(decoded)).toEqual(vector.payloadJson[17]);
    const metadata = C.GeneralTransactionMetadata.from_hex(
      vector.metadataCborHex,
    );
    expect(toVectorJson(metadata.get(CIP179_LABEL))).toEqual(
      vector.payloadJson[17],
    );
  },
);
