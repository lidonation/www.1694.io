import { NotFoundException } from '@nestjs/common';
import { expect, test } from 'vitest';
import fixtures from '../../test/fixtures/ekklesia/2026-proposals.json';
import { projectEkklesiaTally } from './ekklesia-results.reader';
import { thresholdMet } from './ekklesia-results.contract';

const result = fixtures.data[0].result;
const row = {
  state: 'certified' as const,
  certified_at: new Date(result.certifiedAt),
  options: {
    results: result.certifiedResults,
    resultsByGroup: result.certifiedResultsByGroup,
  },
  participation: {
    ballotParticipation: result.ballotParticipation,
    proposalParticipation: result.proposalParticipation,
  },
  threshold: { percent: 67, comparison: 'gte' },
};

test('serves reported certified DRep power and participation (63 is not 30 + 33 + 27)', () => {
  expect(projectEkklesiaTally(result.proposalId, row)).toMatchObject({
    proposalId: result.proposalId,
    source: 'ekklesia',
    state: 'certified',
    certifiedAt: result.certifiedAt,
    options: [
      { label: 'Yes', count: 30, votingPower: '1556296991432197' },
      { label: 'No', count: 33, votingPower: '1057920745411612' },
      { label: 'Abstain', count: 27, votingPower: '1958920940313756' },
    ],
    participation: {
      drepTotalVotes: 63,
      proposalParticipation: { voterCount: { drep: 63 } },
    },
    threshold: { met: false },
  });
});
test('never substitutes grouped stake results for a missing DRep tally', () => {
  expect(() =>
    projectEkklesiaTally(result.proposalId, {
      ...row,
      options: {
        results: result.certifiedResults,
        resultsByGroup: { stake: { results: result.certifiedResults } },
      },
    }),
  ).toThrow(NotFoundException);
});
test('abstain-only results keep participation but do not evaluate the threshold', () => {
  expect(
    projectEkklesiaTally(result.proposalId, {
      ...row,
      options: {
        results: [
          {
            label: 'Abstain',
            count: 8,
            votingPower: '1234567890123456789012345',
          },
        ],
        source: 'final',
      },
      state: 'live',
      certified_at: null,
    }),
  ).toMatchObject({
    state: 'live',
    certifiedAt: null,
    historicalFinal: true,
    threshold: { met: null },
    options: [
      { votingPower: '0' },
      { votingPower: '0' },
      { votingPower: '1234567890123456789012345' },
    ],
  });
});
test.each(['Yes', 'No'])('does not infer a verdict from %s alone', (label) => {
  const tally = (labels: string[]) =>
    projectEkklesiaTally(result.proposalId, {
      ...row,
      options: {
        results: labels.map((name) => ({
          label: name,
          votingPower: name === label ? '10' : '0',
          count: name === label ? 1 : 0,
        })),
      },
    });
  expect(tally([label]).threshold?.met).toBeNull();
  expect(tally(['Yes', 'No']).threshold?.met).toBe(label === 'Yes');
});

test('applies strict and inclusive cutoffs without rounding large powers', () => {
  const power = 90071992547409930n;
  expect(thresholdMet(power, power, { percent: 50, comparison: 'gt' })).toBe(
    false,
  );
  expect(
    thresholdMet(power + 1n, power, { percent: 50, comparison: 'gt' }),
  ).toBe(true);
  expect(thresholdMet(power, power, { percent: 50, comparison: 'gte' })).toBe(
    true,
  );
  expect(thresholdMet(66999n, 33001n, { percent: 67, comparison: 'gte' })).toBe(
    false,
  );
});
