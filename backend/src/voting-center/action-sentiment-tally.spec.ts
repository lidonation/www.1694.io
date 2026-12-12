import { describe, expect, it } from 'vitest';
import type { ActionSentimentCut } from './action-sentiment.contract';
import {
  tallyNetworkSentiment,
  tallyPoolSentiment,
} from './action-sentiment-tally';

const cut: ActionSentimentCut = {
  epoch: 100,
  delegations: new Map([
    [
      'key:a',
      { pool: 'P', delegatedToDrep: true, lovelace: 9007199254740993n },
    ],
    ['script:a', { pool: 'P', delegatedToDrep: false, lovelace: 100n }],
    ['key:b', { pool: 'Q', delegatedToDrep: true, lovelace: 7n }],
    ['key:c', { pool: 'P', delegatedToDrep: true, lovelace: 20n }],
  ]),
  stakeholderAnswers: new Map([
    ['key:a', { choice: 'yes', hasPrivateNote: true }],
    ['script:a', { choice: 'no', hasPrivateNote: true }],
    ['key:b', { choice: 'abstain', hasPrivateNote: false }],
    ['key:d', { choice: 'no', hasPrivateNote: false }],
  ]),
  votingBodyAnswers: 3,
};

describe('tally at an indexed action cut', () => {
  it('counts only eligible pool delegators and counts private notes only for their included signals', () => {
    expect(tallyPoolSentiment(cut, 'P')).toEqual({
      epoch: 100,
      delegators: 2,
      delegatorsWithoutDrep: 1,
      delegatedLovelace: '9007199254741013',
      counts: { yes: 1, no: 0, abstain: 0 },
      stakeLovelace: { yes: '9007199254740993', no: '0', abstain: '0' },
      otherRespondents: 1,
      privateNoteCount: 1,
    });
  });

  it('counts the same answer once in the network, whether or not its owner moves pool', () => {
    const delegations = new Map(cut.delegations);
    delegations.set('key:a', {
      pool: 'Q',
      delegatedToDrep: true,
      lovelace: 9007199254740993n,
    });
    const next = { ...cut, epoch: 101, delegations };
    expect(tallyPoolSentiment(next, 'P').counts.yes).toBe(0);
    expect(tallyPoolSentiment(next, 'Q').counts.yes).toBe(1);
    expect(tallyNetworkSentiment(cut)).toEqual({
      epoch: 100,
      delegators: 3,
      delegatedLovelace: '9007199254741020',
      counts: { yes: 1, no: 0, abstain: 1 },
      stakeLovelace: { yes: '9007199254740993', no: '0', abstain: '7' },
      otherRespondents: 2,
      votingBodyAnswers: 3,
    });
    expect(tallyNetworkSentiment(next)).toEqual({
      ...tallyNetworkSentiment(cut),
      epoch: 101,
    });
  });
});
