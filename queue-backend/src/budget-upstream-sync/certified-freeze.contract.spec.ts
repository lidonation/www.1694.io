import { expect, it } from 'vitest';
import { canonicalJson, certification } from './certified-freeze.contract';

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
