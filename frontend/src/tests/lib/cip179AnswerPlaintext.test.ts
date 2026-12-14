import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { encodeCip179AnswerPlaintext } from '@/lib/cip179AnswerPlaintext';

type Sealed = {
  answersJson: ([1, number, number] | [4, number, number])[];
  plaintextCborHex: string;
};
const vectors = JSON.parse(
  readFileSync(
    resolve(
      __dirname,
      '../../../../docs/specs/ui-ux/assets/26-survey-vectors/vectors.json',
    ),
    'utf8',
  ),
) as {
  sealed: { transactions: { items: { sealed?: Sealed }[] }[] };
  invalid: { transaction: { items: { sealed?: Sealed }[] } }[];
};
const sealed = [
  ...vectors.sealed.transactions,
  ...vectors.invalid.map(({ transaction }) => transaction),
].flatMap(({ items }) =>
  items.flatMap(({ sealed }) => (sealed ? [sealed] : [])),
);

test.each(sealed)(
  'matches a pinned sealed plaintext vector: $plaintextCborHex',
  ({ answersJson, plaintextCborHex }) => {
    const encoded = encodeCip179AnswerPlaintext(
      answersJson.map(([type, question, value]) =>
        type === 1
          ? { type, question, option: value }
          : { type, question, value },
      ),
    );
    expect(Buffer.from(encoded).toString('hex')).toBe(plaintextCborHex);
  },
);

test('encodes all answer tags, including exact wide integers and canonical custom maps', () => {
  const custom = new Map<number | string, Uint8Array | number>([
    ['z', 1],
    [24, new Uint8Array([0])],
    [0, 3],
    [-1, 4],
  ]);
  expect(
    Buffer.from(
      encodeCip179AnswerPlaintext([
        { type: 0, question: 0, value: custom },
        { type: 1, question: 1, option: 2 },
        { type: 2, question: 2, options: [] },
        { type: 3, question: 3, options: [2, 1] },
        { type: 4, question: 4, value: -4294967296 },
        { type: 5, question: 5, pairs: [[0, 4294967296]] },
        { type: 6, question: 6, pairs: [[1, 0]] },
      ]),
    ).toString('hex'),
  ).toBe(
    '87830000a40003181841002004617a0183010102830202808303038202018304043affffffff8305058182001b000000010000000083060681820100',
  );
});

test('encodes signed zero as an integer, matching on-chain metadata', () => {
  const encoded = encodeCip179AnswerPlaintext([
    { type: 4, question: 0, value: -0 },
  ]);
  expect(Buffer.from(encoded).toString('hex')).toBe('8183040000');
});

test('rejects values outside the Cardano metadatum subset before encryption', () => {
  expect(() => encodeCip179AnswerPlaintext([])).toThrow(RangeError);
  expect(() =>
    encodeCip179AnswerPlaintext([
      { type: 4, question: 0, value: Number.MAX_SAFE_INTEGER + 1 },
    ]),
  ).toThrow(RangeError);
  expect(() =>
    encodeCip179AnswerPlaintext([
      { type: 0, question: 0, value: 'あ'.repeat(22) },
    ]),
  ).toThrow(RangeError);
});
