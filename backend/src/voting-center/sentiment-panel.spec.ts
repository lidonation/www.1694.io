import { describe, expect, it } from 'vitest';
import type { Choice } from './drep-queue.contract';
import type { PanelSnapshot } from './sentiment-panel.contract';
import { projectSentimentPanel } from './sentiment-panel';

function fixture(
  size: number,
  yes: number,
  no = 0,
  abstain = 0,
): PanelSnapshot {
  const delegatedStake = new Map<string, bigint>();
  const answers = new Map<string, Choice>();
  for (let i = 0; i < size; i++) {
    const key = `key:${i}`;
    delegatedStake.set(key, 1n);
    if (i < yes) answers.set(key, 'yes');
    else if (i < yes + no) answers.set(key, 'no');
    else if (i < yes + no + abstain) answers.set(key, 'abstain');
  }
  return { epoch: 100, delegatedStake, answers };
}

describe('DRep sentiment panel', () => {
  it.each([
    [412, 96, 'medium'],
    [412, 37, 'low'],
    [412, 171, 'high'],
    [100, 30, 'high'],
    [96, 29, 'medium'],
    [90, 9, 'low'],
    [669, 200, 'medium'],
    [100, 10, 'medium'],
    [101, 10, 'low'],
  ])(
    'uses both confidence thresholds for %i delegators and %i responses',
    (size, signals, level) => {
      expect(
        projectSentimentPanel(fixture(size, signals), [], null).confidence,
      ).toBe(level);
    },
  );

  it('finds different headcount and stake leaders without losing lovelace precision', () => {
    const base = fixture(412, 59, 29, 8);
    const delegatedStake = new Map(base.delegatedStake);
    delegatedStake.set('key:60', 9007199254740993n);
    const result = projectSentimentPanel({ ...base, delegatedStake }, [], null);
    expect(result.counts).toEqual({ yes: 59, no: 29, abstain: 8 });
    expect(result.stakeLovelace.no).toBe('9007199254741021');
    expect(result.flags.disagreement).toEqual({
      headcount: 'yes',
      stake: 'no',
    });
  });

  it('suppresses vote difference in a close race or a tie', () => {
    expect(
      projectSentimentPanel(fixture(412, 18, 17, 2), [], 'no').flags,
    ).toEqual({
      closeLeadPoints: 100 / 37,
      disagreement: null,
      differs: null,
    });
    expect(
      projectSentimentPanel(fixture(2, 1, 1), [], 'abstain').flags
        .closeLeadPoints,
    ).toBe(0);
  });

  it('does not round before testing the 5 point boundary', () => {
    expect(
      projectSentimentPanel(fixture(1001, 525, 475, 1), [], 'no').flags
        .closeLeadPoints,
    ).not.toBeNull();
    expect(
      projectSentimentPanel(fixture(20, 10, 9, 1), [], 'no').flags,
    ).toEqual({
      closeLeadPoints: null,
      disagreement: null,
      differs: { vote: 'no', headcount: 'yes' },
    });
  });

  it('uses the delegation at each cut and keeps other respondents out of totals', () => {
    const earlier = fixture(2, 1, 1);
    const current: PanelSnapshot = {
      epoch: 101,
      delegatedStake: new Map([
        ['key:1', 42n],
        ['script:0', 8n],
      ]),
      answers: earlier.answers,
    };
    const result = projectSentimentPanel(current, [earlier], null);
    expect(result).toMatchObject({
      signals: 1,
      delegators: 2,
      otherRespondents: 1,
      signalledLovelace: '42',
      delegatedLovelace: '50',
    });
    expect(result.trend).toEqual([
      { epoch: 100, counts: { yes: 1, no: 1, abstain: 0 } },
      { epoch: 101, counts: { yes: 0, no: 1, abstain: 0 } },
    ]);
  });

  it('rejects history that is not strictly earlier and in epoch order', () => {
    const at = (epoch: number) => ({ ...fixture(2, 1), epoch });
    const current = at(102);
    for (const history of [[at(102)], [at(103)], [at(101), at(100)]]) {
      expect(() => projectSentimentPanel(current, history, null)).toThrow(
        RangeError,
      );
    }
  });

  it('has no label, flags or trend with zero signals', () => {
    expect(
      projectSentimentPanel(
        fixture(412, 0),
        [{ ...fixture(3, 3), epoch: 99 }],
        'no',
      ),
    ).toMatchObject({
      confidence: null,
      flags: { disagreement: null, closeLeadPoints: null, differs: null },
      trend: [],
    });
  });
});
