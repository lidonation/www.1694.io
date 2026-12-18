import { expect, it } from 'vitest';
import {
  canonicalJson,
  certification,
  LEGACY_FINAL_BALLOTS,
  legacyFinal,
} from './certified-freeze.contract';

const result = {
  id: 'a',
  snapshot: 's',
  version: 1,
  at: '2026-07-12T00:00:00Z',
};
const ballot = {
  id: 'ballot',
  status: 'closed',
  end: '2026-07-05T00:00:00Z',
  proposalCount: 2,
};
const pass = {
  ballotId: 'ballot',
  startedAt: '2026-07-06T00:00:00Z',
  proposalIds: ['a', 'b'],
};
const complete = [result, { ...result, id: 'b' }];

it('requires a complete certification and a matching post-vote voter pass', () => {
  expect(certification(ballot, pass, complete)).toMatchObject({
    snapshot: 's',
    version: 1,
  });
  expect(
    certification({ ...ballot, status: 'open' }, pass, complete),
  ).toBeNull();
  expect(certification(ballot, pass, [])).toBeNull();
  expect(certification(ballot, pass, [result])).toBeNull();
  expect(
    certification(ballot, pass, [result, { ...result, id: 'b', at: null }]),
  ).toBeNull();
  expect(
    certification(ballot, { ...pass, proposalIds: ['a', 'c'] }, complete),
  ).toBeNull();
  expect(
    certification(ballot, { ...pass, startedAt: ballot.end }, complete),
  ).toBeNull();
  expect(() =>
    certification(ballot, pass, [
      result,
      { ...result, id: 'b', snapshot: 'other' },
    ]),
  ).toThrow('Mixed Ekklesia certification');
  expect(() =>
    certification(ballot, pass, [result, { ...result, id: 'b', version: 2 }]),
  ).toThrow('Mixed Ekklesia certification');
});

it('freezes final legacy results only for the approved 2025 ballot', () => {
  const legacy = { ...ballot, id: '680d1b63565577986442d123' };
  const legacyPass = { ...pass, ballotId: legacy.id };
  const final = [
    { id: 'a', final: true, updatedAt: '2025-05-08T09:15:47.730Z' },
    { id: 'b', final: true, updatedAt: '2025-05-07T00:00:00.000Z' },
  ];
  expect([...LEGACY_FINAL_BALLOTS]).toEqual([legacy.id]);
  // The observed 2025 shape still fails the default certified gate.
  expect(
    certification(legacy, legacyPass, [
      { id: 'a', snapshot: null, version: null, at: null },
      { id: 'b', snapshot: null, version: null, at: null },
    ]),
  ).toBeNull();
  expect(legacyFinal(legacy, legacyPass, final)).toEqual({
    basis: 'legacy-final',
    source: 'final',
    resultsUpdatedAt: '2025-05-08T09:15:47.730Z',
  });
  expect(
    legacyFinal(
      legacy,
      legacyPass,
      final.map((row) => ({ ...row, updatedAt: null })),
    ),
  ).toMatchObject({ resultsUpdatedAt: null });
  expect(legacyFinal(ballot, pass, final)).toBeNull();
  expect(
    legacyFinal({ ...legacy, status: 'open' }, legacyPass, final),
  ).toBeNull();
  expect(legacyFinal(legacy, legacyPass, final.slice(1))).toBeNull();
  expect(
    legacyFinal(legacy, legacyPass, [final[0], { ...final[1], final: false }]),
  ).toBeNull();
  expect(legacyFinal(legacy, undefined, final)).toBeNull();
  expect(
    legacyFinal(legacy, { ...legacyPass, startedAt: legacy.end }, final),
  ).toBeNull();
  expect(
    legacyFinal(legacy, { ...legacyPass, proposalIds: ['a'] }, final),
  ).toBeNull();
});

it('serializes object keys in canonical order, including integer-like names', () => {
  expect(
    canonicalJson({
      zebra: 1,
      '2': [true, null],
      '10': { power: '9007199254740993' },
      alpha: 'é',
    }),
  ).toBe(
    '{"10":{"power":"9007199254740993"},"2":[true,null],"alpha":"é","zebra":1}',
  );
});
