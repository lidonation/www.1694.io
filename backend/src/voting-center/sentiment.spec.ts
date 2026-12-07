import { expect, test } from 'vitest';
import { chainStatus, tally } from './sentiment';

const counts = (yes: number, no: number, abstain: number) => [
  ...Array<'yes'>(yes).fill('yes'),
  ...Array<'no'>(no).fill('no'),
  ...Array<'abstain'>(abstain).fill('abstain'),
];

test('spec 20, 7.2: the worked examples lead and too-close results', () => {
  expect(tally(counts(59, 29, 8))).toEqual({
    count: 96,
    yes: 59,
    no: 29,
    abstain: 8,
    lead: 'yes',
    tooClose: false,
  });
  expect(tally(counts(18, 17, 2))).toMatchObject({
    lead: 'yes',
    tooClose: true,
  });
  expect(tally(counts(118, 41, 12))).toMatchObject({
    lead: 'yes',
    tooClose: false,
  });
  expect(tally([])).toEqual({
    count: 0,
    yes: 0,
    no: 0,
    abstain: 0,
    lead: null,
    tooClose: false,
  });
});

test('a lead of exactly 5.0 points is not too close; a tie has no leader', () => {
  expect(tally(counts(21, 19, 0))).toMatchObject({
    lead: 'yes',
    tooClose: false,
  });
  expect(tally(counts(10, 10, 3))).toMatchObject({
    lead: null,
    tooClose: true,
  });
});

const vote = (choice: 'yes' | 'no' | 'abstain') => ({ choice });

test('no vote is open; a vote is voted while the lean has not moved away from it', () => {
  expect(chainStatus(null, null, tally(counts(5, 1, 0)))).toEqual({
    kind: 'open',
  });
  expect(
    chainStatus(vote('no'), tally(counts(1, 4, 0)), tally(counts(1, 6, 0))),
  ).toEqual({ kind: 'voted', vote: 'no' });
});

test('changed: the lean moved away from the vote after it was cast', () => {
  expect(
    chainStatus(vote('no'), tally(counts(1, 4, 0)), tally(counts(9, 4, 0))),
  ).toEqual({ kind: 'changed', vote: 'no', lean: 'yes' });
  expect(chainStatus(vote('no'), tally([]), tally(counts(3, 1, 0)))).toEqual({
    kind: 'changed',
    vote: 'no',
    lean: 'yes',
  });
});

test('re-voting alone does not set Changed', () => {
  // Yes already led when the DRep (re-)voted No; nothing moved afterwards.
  expect(
    chainStatus(vote('no'), tally(counts(9, 4, 0)), tally(counts(9, 4, 0))),
  ).toEqual({ kind: 'voted', vote: 'no' });
});

test('a too-close lean, or a vote with no known chain position, is never Changed', () => {
  expect(
    chainStatus(vote('no'), tally(counts(1, 4, 0)), tally(counts(18, 17, 2))),
  ).toEqual({ kind: 'voted', vote: 'no' });
  expect(chainStatus(vote('no'), null, tally(counts(9, 1, 0)))).toEqual({
    kind: 'voted',
    vote: 'no',
  });
});

test('generated cases: Changed always names a clear lean that differs from the vote and from the lean at the vote', () => {
  let seed = 581;
  const next = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31);
  const pick = () => (['yes', 'no', 'abstain'] as const)[next() % 3];
  const answers = () => Array.from({ length: next() % 60 }, pick);
  let changed = 0;
  for (let run = 0; run < 2000; run += 1) {
    const cast = pick();
    const atVote = tally(answers());
    const current = tally(answers());
    const status = chainStatus(vote(cast), atVote, current);
    if (status.kind !== 'changed') continue;
    changed += 1;
    expect(status.lean).toBe(current.lead);
    expect(current.tooClose).toBe(false);
    expect(status.lean).not.toBe(cast);
    expect(status.lean).not.toBe(atVote.lead);
  }
  expect(changed).toBeGreaterThan(0);
});
