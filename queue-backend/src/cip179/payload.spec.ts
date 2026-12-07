import { describe, expect, it } from 'vitest';
import { decodeCbor } from './cbor';
import {
  CIP179_FIXTURES,
  Encodable,
  encodeCbor,
  filled,
  fromHex,
} from './cip179.fixtures';
import {
  Decoded,
  Definition,
  PayloadError,
  Response,
  decodePayload,
} from './payload';

const payload = (name: keyof typeof CIP179_FIXTURES) =>
  decodePayload(decodeCbor(fromHex(CIP179_FIXTURES[name])));
function only<T>(p: ReturnType<typeof decodePayload>): T {
  expect(p.items).toHaveLength(1);
  const [item] = p.items;
  if (!item.ok) throw new Error(item.reason);
  return item.value as T;
}
const definitionOf = (name: keyof typeof CIP179_FIXTURES) =>
  only<Definition>(payload(name));
const responseOf = (name: keyof typeof CIP179_FIXTURES) =>
  only<Response>(payload(name));
const owner = { kind: 0, hash: 'cd'.repeat(28) };

describe('CIP-179 payload decoding from real CBOR', () => {
  it('decodes every published example', () => {
    for (const name of Object.keys(
      CIP179_FIXTURES,
    ) as (keyof typeof CIP179_FIXTURES)[]) {
      const p = payload(name);
      expect(
        p.items.every((i) => i.ok),
        name,
      ).toBe(true);
    }
  });

  it('reads a single-choice definition with chunked text and roles', () => {
    const d = definitionOf('survey-mixed-role-shared');
    expect(d).toMatchObject({
      specVersion: 5,
      owner,
      eligibleRoles: [0, 1, 3],
      endEpoch: 523,
    });
    expect(d.questions[0]).toEqual({
      tag: 1,
      prompt: 'Which implementation stream should be prioritized?',
      options: ['Ledger simplification', 'Governance UX', 'Committee tooling'],
      optionCount: 3,
      required: false,
    });
  });

  it('reads multi-select and ranking questions and joins chunked text', () => {
    const d = definitionOf('readme-multi-select-ranking');
    expect(d.description).toBe(
      'Select candidate CIPs for potential inclusion in the Dijkstra hard fork.',
    );
    expect(d.questions.map((q) => q.tag)).toEqual([2, 3]);
    expect(d.questions[0]).toMatchObject({
      prompt: 'Which CIPs should be shortlisted for Dijkstra?',
      minSelections: 1,
      maxSelections: 4,
    });
    expect(d.questions[1]).toMatchObject({
      minRanked: 1,
      maxRanked: 3,
      optionCount: 4,
    });
  });

  it('reads a multi-select with min 0, numeric-range with step and a custom method', () => {
    expect(definitionOf('survey-multi-select').questions[0]).toMatchObject({
      tag: 2,
      minSelections: 0,
    });
    expect(definitionOf('survey-numeric-range').questions[0]).toMatchObject({
      tag: 4,
      min: 10n,
      max: 1000n,
      step: 5n,
    });
    const custom = definitionOf('survey-custom-method');
    expect(custom.questions[0]).toMatchObject({
      tag: 0,
      method: {
        url: 'ipfs://bafybeigdyrzt6z6u3mri4u7mxh2r3e5f2trz7rxx2jx6d5yj4v5nx4qjxm',
        hash: '6f1d9e1bc771ac5f8194f3152df64d9fda9ae28f42f23f8f4d0c9dcb2f4d8f7a',
      },
    });
    expect(custom.contentAnchor).toEqual({
      url: 'ipfs://bafyroadmapsurvey',
      hash: 'aa'.repeat(32),
    });
  });

  it('reads an external-content points question by option count', () => {
    const d = definitionOf('readme-external-points');
    expect(d.questions[0]).toEqual({
      tag: 5,
      prompt: '',
      options: null,
      optionCount: 4,
      budget: 100n,
      required: false,
    });
  });

  it('reads a rating question with labels, require_all and required', () => {
    expect(definitionOf('rating-labels').questions[0]).toEqual({
      tag: 6,
      prompt: 'Rate the work streams',
      options: ['Ledger', 'Governance UX'],
      optionCount: 2,
      scale: { kind: 'labels', labels: ['bad', 'average', 'good'] },
      requireAll: true,
      required: true,
    });
  });

  it('reads responses: survey reference bytes, credential, answers, rationale', () => {
    const r = responseOf('readme-response');
    expect(r).toEqual({
      specVersion: 5,
      surveyRef: { txHash: 'ef'.repeat(32), index: 0 },
      role: 0,
      credential: { kind: 0, hash: 'ab'.repeat(28) },
      answers: [
        { tag: 2, question: 0, options: [1, 3] },
        { tag: 3, question: 1, ranking: [3, 1, 0] },
      ],
      sealed: null,
      rationale: { url: 'ipfs://bafy...rationale', hash: 'bb'.repeat(32) },
    });
    expect(responseOf('response-multi-select-empty').answers).toEqual([
      { tag: 2, question: 0, options: [] },
    ]);
    expect(responseOf('response-custom-method').answers).toEqual([
      {
        tag: 0,
        question: 0,
        value: {
          map: [
            {
              k: { string: 'ranking' },
              v: { list: [{ int: 2 }, { int: 0 }, { int: 1 }] },
            },
          ],
        },
      },
    ]);
    expect(responseOf('rating-response').answers).toEqual([
      {
        tag: 6,
        question: 0,
        ratings: [
          [0, 2n],
          [1, 0n],
        ],
      },
    ]);
  });

  it('reads a cancellation as survey references', () => {
    expect(payload('cancellation')).toEqual({
      tag: 2,
      items: [
        {
          ok: true,
          value: { txHash: 'ef'.repeat(32), index: 0 },
          reason: null,
        },
      ],
    });
  });

  const response = (fields: [number, Encodable][]) =>
    decodePayload(decodeCbor(encodeCbor([1, [new Map(fields)]])));
  const base: [number, Encodable][] = [
    [0, 5],
    [1, [filled('ef', 32), 0]],
    [2, 3],
    [3, [0, filled('ab', 28)]],
    [4, [[1, 0, 0]]],
  ];

  it('reads sealed answers as chunked ciphertext bytes', () => {
    const p = response([
      ...base.slice(0, 4),
      [4, [filled('01', 64), filled('02', 3)]],
    ]);
    expect(p.items[0]).toMatchObject({
      ok: true,
      value: { answers: null, sealed: '01'.repeat(64) + '020202' },
    });
  });

  it('marks another schema version as unsupported before reading it', () => {
    const p = response([
      [0, 4],
      [1, 'not a ref'],
    ]);
    expect(p.items[0]).toEqual({
      ok: false,
      value: null,
      reason: 'unsupported_version',
      version: 4,
    });
  });

  it.each([
    ['a 32-byte credential', [3, [0, filled('ab', 32)]]],
    ['a text survey id', [1, ['ef'.repeat(32), 0]]],
    ['an unknown answer tag', [4, [[9, 0, 0]]]],
    ['negative points', [4, [[5, 0, [[0, -1]]]]]],
    ['a survey index above uint16', [1, [filled('ef', 32), 70000]]],
  ] as [string, [number, Encodable]][])(
    'marks %s as malformed and keeps the batch',
    (_n, field) => {
      const fields = base.map<[number, Encodable]>(([k, v]) =>
        k === field[0] ? field : [k, v],
      );
      const p = decodePayload(
        decodeCbor(encodeCbor([1, [new Map(fields), new Map(base)]])),
      );
      expect(p.items.map((i: Decoded<unknown>) => i.ok)).toEqual([false, true]);
      expect(p.items[0]).toEqual({
        ok: false,
        value: null,
        reason: 'malformed',
      });
    },
  );

  it('marks unordered map keys as malformed and ignores unknown higher keys', () => {
    // Key 1 is encoded before key 0.
    const bad = decodeCbor(
      fromHex(
        '820181a501825820' +
          'ef'.repeat(32) +
          '000005020303' +
          '8200581c' +
          'ab'.repeat(28) +
          '0481830100' +
          '00',
      ),
    );
    expect(decodePayload(bad).items[0]).toEqual({
      ok: false,
      value: null,
      reason: 'malformed',
    });
    const extra = response([...base, [9, 'future field']]);
    expect(extra.items[0].ok).toBe(true);
  });

  it('rejects a payload whose outer shape is wrong', () => {
    expect(() => decodePayload(decodeCbor(encodeCbor([7, [1]])))).toThrow(
      PayloadError,
    );
    expect(() => decodePayload(decodeCbor(encodeCbor([1, []])))).toThrow(
      PayloadError,
    );
    expect(() =>
      decodePayload(decodeCbor(encodeCbor(new Map([[0, 1]])))),
    ).toThrow(PayloadError);
  });
});
