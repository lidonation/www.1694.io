import { describe, expect, it } from 'vitest';
import {
  getStakeFreshness,
  getVotingPower,
  sumEnactedWithdrawals,
  type StakeSnapshotRow,
} from './governance-outlook';

const row = (
  drepId: string,
  amount: string,
  overrides: Partial<StakeSnapshotRow> = {},
): StakeSnapshotRow => ({
  drep_id: drepId,
  hex: '',
  amount_lovelace: amount,
  snapshot_epoch_no: 594,
  snapshotted_at: '2026-11-01T10:00:00.000Z',
  ...overrides,
});

describe('Governance Outlook stake snapshot', () => {
  it('deduplicates credential aliases and keeps both automatic options apart', () => {
    const credential = 'ab'.repeat(28);
    const rows = [
      row('legacy', '1000000', { hex: credential, snapshot_epoch_no: 593 }),
      row('cip129', '2000001', { hex: `22${credential.toUpperCase()}` }),
      row('other', '3000000', { hex: 'cd'.repeat(28) }),
      row('drep_always_abstain', '4000000'),
      row('drep_always_no_confidence', '5000000'),
    ];
    expect(getVotingPower(rows)).toEqual({
      delegatedToDReps: 5.000001,
      alwaysAbstain: 4,
      alwaysNoConfidence: 5,
      total: 14.000001,
    });
    expect(getVotingPower([...rows].reverse())).toEqual(getVotingPower(rows));
  });

  it('reports the oldest represented snapshot, not a newer alias or request time', () => {
    const rows = [
      row('a', '1', { snapshot_epoch_no: 590 }),
      row('b', '2', { snapshotted_at: '2026-10-31T09:00:00Z' }),
    ];
    expect(getStakeFreshness(rows)).toEqual({
      epoch: 590,
      updatedAt: '2026-10-31T09:00:00.000Z',
    });
  });

  it.each([
    { rows: [] },
    { rows: [row('a', '1', { snapshot_epoch_no: null })] },
    { rows: [row('a', '1', { snapshotted_at: null })] },
    { rows: [row('a', '1', { snapshotted_at: 'not-a-date' })] },
  ])('does not invent freshness for missing provenance %#', ({ rows }) => {
    expect(getStakeFreshness(rows).updatedAt).toBeNull();
  });

  it('supports zero stake and full ada without shortening', () => {
    expect(getVotingPower([]).total).toBe(0);
    const power = getVotingPower([row('a', '45000000000123456')]);
    expect(power.delegatedToDReps).toBeCloseTo(45000000000.12346, 5);
  });
});

describe('enacted treasury withdrawal amounts', () => {
  it('adds every recipient once and never counts deposits or constitution scripts', () => {
    expect(
      sumEnactedWithdrawals([
        {
          governance_description: {
            tag: 'TreasuryWithdrawals',
            contents: [
              [
                [{ credential: {} }, 1000000],
                [{ credential: {} }, '2000001'],
              ],
              'script-hash',
            ],
          },
        },
        {
          governance_description: {
            tag: 'TreasuryWithdrawals',
            contents: [[[{ credential: {} }, '5000000']], null],
          },
        },
      ]),
    ).toBe(8.000001);
    expect(sumEnactedWithdrawals([])).toBe(0);
  });

  it.each([
    null,
    { tag: 'InfoAction' },
    { tag: 'TreasuryWithdrawals', contents: [] },
    { tag: 'TreasuryWithdrawals', contents: [[['recipient', -1]], null] },
    { tag: 'TreasuryWithdrawals', contents: [[['recipient', 1.5]], null] },
    {
      tag: 'TreasuryWithdrawals',
      contents: [[['recipient', Number.MAX_SAFE_INTEGER + 1]], null],
    },
    {
      tag: 'TreasuryWithdrawals',
      contents: [[['recipient', 'invalid']], null],
    },
  ])(
    'returns unknown instead of a partial or misleading total for %j',
    (description) => {
      expect(
        sumEnactedWithdrawals([{ governance_description: description }]),
      ).toBeNull();
    },
  );
});
