import { describe, expect, it } from 'vitest';
import type { PoolSentimentTotals } from './action-sentiment.contract';
import {
  projectNetworkSentiment,
  projectPoolSentiment,
} from './action-sentiment';

const workedExample: PoolSentimentTotals = {
  epoch: 100,
  delegators: 412,
  counts: { yes: 59, no: 29, abstain: 8 },
  stakeLovelace: { yes: '59', no: '9007199254741021', abstain: '8' },
  delegatedLovelace: '9007199254741404',
  otherRespondents: 0,
  delegatorsWithoutDrep: 312,
  privateNoteCount: 3,
};

const networkTotals = {
  ...workedExample,
  otherRespondents: 12,
  votingBodyAnswers: 9,
};

const history = [{ epoch: 99, counts: { yes: 1, no: 0, abstain: 0 } }];

describe('action sentiment projection', () => {
  it('uses the same worked confidence and flags on pool and network bases', () => {
    for (const result of [
      projectPoolSentiment(workedExample, history, 'no'),
      projectNetworkSentiment(networkTotals, history, 'no'),
    ]) {
      expect(result).toMatchObject({
        measuredAmong: 412,
        confidence: 'medium',
        signalledLovelace: '9007199254741088',
        flags: {
          disagreement: { headcount: 'yes', stake: 'no' },
          differs: { vote: 'no', headcount: 'yes' },
          closeLeadPoints: null,
        },
        trend: [...history, { epoch: 100, counts: workedExample.counts }],
      });
    }
  });

  it('omits F3 when there is no vote and keeps network exclusions separate', () => {
    const result = projectNetworkSentiment(networkTotals, [], null);
    expect(result.flags).not.toHaveProperty('differs');
    expect(result.notCounted).toEqual({
      walletsWithoutDrep: 12,
      votingBodyAnswers: 9,
    });
    expect(result.signals).toBe(96);
  });

  it('returns the excluded pool population and private note count without echoing input metadata', () => {
    const counts = { ...workedExample.counts, privateNote: 'must not escape' };
    const totals = { ...workedExample, counts, privateNote: 'must not escape' };
    const result = projectPoolSentiment(totals, [{ epoch: 99, counts }], null);
    expect(result).toMatchObject({
      delegatorsWithoutDrep: 312,
      privateNoteCount: 3,
    });
    expect(JSON.stringify(result)).not.toContain('must not escape');
  });

  it('suppresses F3 for close results even when a vote exists', () => {
    const totals = {
      ...networkTotals,
      counts: { yes: 18, no: 17, abstain: 2 },
    };
    const result = projectNetworkSentiment(totals, [], 'no');
    expect(result.flags.closeLeadPoints).toBe(100 / 37);
    expect(result.flags.differs).toBeNull();
  });
});
