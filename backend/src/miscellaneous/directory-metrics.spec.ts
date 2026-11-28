import { describe, it, expect } from 'vitest';
import {
  getConcentration,
  getTurnout,
  type TurnoutVote,
  type EpochStakeRow,
} from './directory-metrics';
import { getVotingPower, type StakeSnapshotRow } from './governance-outlook';

const stake = (
  id: string,
  amount: string,
  hex = '',
  epoch = 100,
): StakeSnapshotRow => ({
  drep_id: id,
  hex,
  amount_lovelace: amount,
  snapshot_epoch_no: epoch,
  snapshotted_at: '2026-11-01T00:00:00Z',
});
const vote = (
  proposal: string,
  voter: string,
  power: string | null,
  hex = '',
): TurnoutVote => ({
  proposal_id: proposal,
  voter,
  hex,
  voting_power_lovelace: power,
});
const historical = (
  id: string,
  amount: string,
  epoch: number,
  active = true,
  hex = '',
): EpochStakeRow => ({
  ...stake(id, amount, hex, epoch),
  active,
});

describe('directory concentration', () => {
  it('uses the split denominator, excludes options and ranks one representative per alias', () => {
    const rows = Array.from({ length: 120 }, (_, i) =>
      stake(`d${i}`, '1000000'),
    );
    rows.push(
      stake('alias', '1000000', '22' + 'a'.repeat(56)),
      stake('legacy', '900000000', 'a'.repeat(56), 99),
    );
    rows.push(
      stake('drep_always_abstain', '99999999999'),
      stake('drep_always_no_confidence', '99999999999'),
    );
    expect(getVotingPower(rows).delegatedToDReps).toBe(121);
    const shares = getConcentration(rows);
    expect(shares.top10).toBeCloseTo(1000 / 121, 5);
    expect(shares.top25).toBeCloseTo(2500 / 121, 5);
    expect(shares.top50).toBeCloseTo(5000 / 121, 5);
    expect(shares.top100).toBeCloseTo(10000 / 121, 5);
    expect(Object.values(shares)).toEqual(
      Object.values(shares).toSorted((a, b) => a - b),
    );
  });
  it('handles empty, zero and fewer than ten representatives without overflow', () => {
    expect(Object.values(getConcentration([]))).toEqual([0, 0, 0, 0]);
    expect(Object.values(getConcentration([stake('zero', '0')]))).toEqual([
      0, 0, 0, 0,
    ]);
    expect(
      Object.values(getConcentration([stake('one', '45000000000000000')])),
    ).toEqual([100, 100, 100, 100]);
  });
  it('has bounded monotonic shares for deterministic varying distributions', () => {
    for (let n = 1; n < 160; n += 7) {
      const values = Object.values(
        getConcentration(
          Array.from({ length: n }, (_, i) =>
            stake(`d${i}`, String(BigInt(i + 1) ** 5n)),
          ),
        ),
      );
      expect(values.every((v) => v >= 0 && v <= 100)).toBe(true);
      expect(values).toEqual(values.toSorted((a, b) => a - b));
    }
  });
});

describe('six-epoch turnout', () => {
  const actions = [
    { id: 'a', closed_epoch: 100 },
    { id: 'b', closed_epoch: 95 },
  ];
  it('averages per action using historical active power, not current power', () => {
    const result = getTurnout(
      actions,
      [vote('a', 'alice', '60'), vote('b', 'bob', '10')],
      [
        historical('alice', '60', 100),
        historical('inactive', '1000', 100, false),
        historical('other', '40', 100),
        historical('bob', '10', 95),
        historical('other', '10', 95),
        historical('drep_always_abstain', '999', 95),
      ],
      [stake('alice', '9999')],
      100,
    );
    expect(result).toMatchObject({
      percentage: 55,
      actionCount: 2,
      denominator: 'epoch_snapshot',
      voteCount: 2,
      storedPowerVoteCount: 2,
      missingPowerVoteCount: 0,
    });
  });
  it('counts aliases and changed votes once, using the first (latest) row', () => {
    const hex = 'b'.repeat(56);
    const result = getTurnout(
      [actions[0]],
      [vote('a', 'new', '40', '22' + hex), vote('a', 'old', '10', hex)],
      [],
      [stake('new', '100')],
      100,
    );
    expect(result).toMatchObject({
      percentage: 40,
      voteCount: 1,
      denominator: 'current',
    });
  });
  it('fills missing power from a closing-epoch alias snapshot and ignores current voter power', () => {
    const hex = 'c'.repeat(56);
    expect(
      getTurnout(
        [actions[0]],
        [vote('a', 'old', null, hex)],
        [
          historical('new', '10', 100, true, '22' + hex),
          historical('other', '30', 100),
        ],
        [stake('old', '999')],
        100,
      ),
    ).toMatchObject({
      percentage: 25,
      voteCount: 1,
      storedPowerVoteCount: 0,
      missingPowerVoteCount: 0,
    });
    expect(
      getTurnout(
        [actions[0]],
        [vote('a', 'old', null)],
        [],
        [stake('old', '999')],
        100,
      ),
    ).toMatchObject({
      percentage: null,
      missingPowerVoteCount: 1,
      actionCount: 1,
    });
  });
  it('excludes actions outside inclusive current-minus-five window and includes zero-vote actions', () => {
    const result = getTurnout(
      [
        ...actions,
        { id: 'old', closed_epoch: 94 },
        { id: 'future', closed_epoch: 101 },
      ],
      [vote('a', 'x', '10'), vote('old', 'x', '100')],
      [],
      [stake('x', '100')],
      100,
    );
    expect(result).toMatchObject({
      percentage: 5,
      actionCount: 2,
      voteCount: 1,
    });
    expect(getTurnout([], [], [], [], 100)).toMatchObject({
      percentage: null,
      actionCount: 0,
    });
    expect(getTurnout(actions, [], [], [], null)).toMatchObject({
      percentage: null,
      actionCount: 0,
      denominator: 'unavailable',
    });
  });
  it('rounds the per-action mean to six decimal places', () => {
    const result = getTurnout(
      [
        { id: 'a', closed_epoch: 100 },
        { id: 'b', closed_epoch: 99 },
        { id: 'c', closed_epoch: 98 },
      ],
      [vote('a', 'x', '1'), vote('b', 'x', '1'), vote('c', 'x', '2')],
      [],
      [stake('x', '3')],
      100,
    );
    expect(result.percentage).toBe(44.444444);
  });
  it('reports mixed denominators and rejects impossible or zero-denominator percentages', () => {
    expect(
      getTurnout(
        actions,
        [vote('a', 'x', '10')],
        [historical('x', '100', 100)],
        [stake('x', '100')],
        100,
      ),
    ).toMatchObject({ percentage: 5, denominator: 'mixed' });
    expect(
      getTurnout(
        [actions[0]],
        [vote('a', 'x', '101')],
        [],
        [stake('x', '100')],
        100,
      ).percentage,
    ).toBeNull();
    expect(getTurnout([actions[0]], [], [], [], 100).percentage).toBeNull();
  });
});
