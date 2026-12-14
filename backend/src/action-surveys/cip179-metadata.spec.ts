import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { expect, test } from 'vitest';
import {
  definitionPayload,
  encodeCip179Metadata,
  encodeCip179Payload,
  responsePayload,
} from './cip179-metadata';
import { definitionMetadata } from './definition-transaction';
import { cip179ResponseMetadata } from '../voting-center/delegator-signal-metadata';

const owner = [0, 'ab'.repeat(28)] as const;

test('chunks UTF-8 titles and preserves wide signed grid values and budgets', () => {
  const title = `${'a'.repeat(63)}日本🙂`;
  const payload = definitionPayload([
    {
      owner,
      title,
      description: 'd'.repeat(65),
      roles: [0],
      endEpoch: 660,
      mode: [0],
      questions: [
        {
          type: 4,
          prompt: `${'a'.repeat(61)}🙂`,
          grid: [-4294967296, 4294967296, 4294967296],
          required: false,
        },
        {
          type: 5,
          prompt: '',
          optionsOrCount: ['A', 'B'],
          budget: 4294967296,
          required: true,
        },
      ],
    },
  ]);
  const metadata = C.GeneralTransactionMetadata.from_hex(
    encodeCip179Metadata(payload).to_hex(),
  );
  const definition = metadata
    .get(C.BigNum.from_str('17'))
    .as_list()
    .get(1)
    .as_list()
    .get(0)
    .as_map();
  const chunks = definition.get_i32(2).as_list();
  expect([chunks.get(0).as_text(), chunks.get(1).as_text()]).toEqual([
    'a'.repeat(63),
    '日本🙂',
  ]);
  expect(definition.get_i32(3).as_list().get(1).as_text()).toBe('d');
  const questions = definition.get_i32(7).as_list();
  const numeric = questions.get(0).as_list();
  expect(numeric.len()).toBe(3);
  expect(numeric.get(1).as_list().get(1).as_text()).toBe('🙂');
  const grid = numeric.get(2).as_list();
  expect([0, 1, 2].map((i) => grid.get(i).as_int().to_str())).toEqual([
    '-4294967296',
    '4294967296',
    '4294967296',
  ]);
  const points = questions.get(1).as_list();
  expect(points.get(3).as_int().to_str()).toBe('4294967296');
  expect(points.get(4).as_int().to_str()).toBe('1');
});

test('sorts map keys by their deterministic CBOR encoding, not insertion order or key length', () => {
  const values = new Map<number | string, number>([
    ['z', 1],
    [24, 2],
    [0, 3],
    [-1, 4],
    ['aa', 5],
    ['', 6],
  ]);
  expect(encodeCip179Payload([1, [values]]).to_hex()).toBe(
    '820181a6000318180220046006617a0162616105',
  );
});

test('keeps Cardano integer boundaries exact and refuses CBOR bignum tags', () => {
  expect(
    encodeCip179Payload([1, [-(1n << 64n), (1n << 64n) - 1n]]).to_hex(),
  ).toBe('8201823bffffffffffffffff1bffffffffffffffff');
  expect(() => encodeCip179Payload([1, [1n << 64n]])).toThrow(RangeError);
  expect(() => encodeCip179Payload([1, [Number.MAX_SAFE_INTEGER + 1]])).toThrow(
    RangeError,
  );
});

test.each([64, 65])(
  'passes %i ciphertext bytes through unchanged',
  (length) => {
    const ciphertext = Uint8Array.from({ length }, (_, i) => i % 64);
    const response = encodeCip179Payload(
      responsePayload([
        {
          survey: ['cd'.repeat(32), 0],
          role: 0,
          credential: owner,
          answers: { ciphertext },
        },
      ]),
    )
      .as_list()
      .get(1)
      .as_list()
      .get(0)
      .as_map()
      .get_i32(4);
    const actual =
      length === 64
        ? [response.as_bytes()]
        : [
            response.as_list().get(0).as_bytes(),
            response.as_list().get(1).as_bytes(),
          ];
    expect(actual.map((part) => part.length)).toEqual(
      length === 64 ? [64] : [64, 1],
    );
    expect(Buffer.concat(actual)).toEqual(Buffer.from(ciphertext));
  },
);

test('preserves the previous platform definition and key/script response metadata bytes', () => {
  const definition = definitionMetadata(owner[1], [
    {
      endEpoch: 660,
      uri: `ipfs://${'x'.repeat(60)}`,
      document: Buffer.from('{"title":"Synthetic survey"}'),
    },
  ]);
  // Golden bytes measured with the previous encoders on dev.
  expect(definition.to_hex()).toBe(
    `a111820081a90005018200581c${'ab'.repeat(28)}0260036004840001020305190294068100078184016003010882827840697066733a2f2f${'78'.repeat(57)}6378787858206bb65012006a91364bd2f87f869df3808338c39065035c27ab3940e684987294`,
  );
  const signals = [
    {
      txHash: 'cd'.repeat(32),
      index: 42,
      question: 1,
      option: 2,
      note: { uri: `ipfs://b${'a'.repeat(65)}`, hash: '11'.repeat(32) },
    },
  ];
  const key = C.Ed25519KeyHash.from_hex(owner[1]);
  const script = { scriptHash: C.ScriptHash.from_hex(owner[1]) };
  const golden = (tag: '00' | '01') =>
    `a111820181a6000501825820${'cd'.repeat(32)}182a02000382${tag}581c${'ab'.repeat(28)}0481830101020582827840697066733a2f2f62${'61'.repeat(56)}69${'61'.repeat(9)}5820${'11'.repeat(32)}`;
  expect(cip179ResponseMetadata(0, key, signals).to_hex()).toBe(golden('00'));
  expect(cip179ResponseMetadata(0, script, signals).to_hex()).toBe(
    golden('01'),
  );
});
