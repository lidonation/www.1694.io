import { describe, it, expect } from 'vitest';
import { materializeBudgetClose } from './budget-snapshot';
import type { BudgetCloseCapture } from './budget-snapshot.contract';

export const closeCapture = (): BudgetCloseCapture => ({
  reference: {
    id: 'snapshot-test',
    epoch: 600,
    capturedAt: '2026-12-02T13:00:00.000Z',
    source: 'close-source',
  },
  threshold: { percent: 67, comparison: 'gte', basis: 'known_power' },
  powers: [
    { drepId: 'drepA', powerAda: '9007199254740993.000001' },
    { drepId: 'drepB', powerAda: '1.000002' },
    { drepId: 'drepC', powerAda: '700.000000' },
    { drepId: 'non-responder', powerAda: '800.000000' },
  ],
  polls: [
    {
      proposalId: '1',
      pollId: '2',
      responses: [
        {
          id: '10',
          drepId: 'drepA',
          vote: true,
          withdrawn: false,
          createdAt: null,
        },
        {
          id: '11',
          drepId: 'drepB',
          vote: false,
          withdrawn: false,
          createdAt: null,
        },
        {
          id: '12',
          drepId: 'unknown',
          vote: true,
          withdrawn: false,
          createdAt: null,
        },
        {
          id: '13',
          drepId: 'drepC',
          vote: true,
          withdrawn: true,
          createdAt: null,
        },
      ],
    },
  ],
});
describe('immutable close materialization', () => {
  it('uses exact frozen power, threshold and complete response set; never counts withdrawn rows', () => {
    const input = closeCapture();
    const before = structuredClone(input);
    const [result] = materializeBudgetClose(input);
    expect(input).toEqual(before);
    expect(result).toMatchObject({
      state: 'final',
      snapshot: 'snapshot-test',
      threshold: input.threshold,
      snapshotReference: input.reference,
      totalPowerAda: '9007199254740994.000003',
      yes: {
        count: 2,
        powerAda: '9007199254740993.000001',
        unknownPowerCount: 1,
        sharePercent: '99.9999',
      },
      no: {
        count: 1,
        powerAda: '1.000002',
        unknownPowerCount: 0,
        sharePercent: '0.0000',
      },
    });
    expect(result.responders.find((r) => r.id === '13')).toMatchObject({
      withdrawn: true,
      powerAda: null,
      sharePercent: null,
    });
    expect(result.responders.find((r) => r.id === '12')).toMatchObject({
      powerAda: null,
      sharePercent: null,
    });
  });
  it('stores nothing for a deleted response; counts every page-equivalent response beyond 1000', () => {
    const input = closeCapture();
    input.powers = [];
    input.polls[0].responses = Array.from({ length: 1001 }, (_, i) => ({
      id: String(i),
      drepId: `drep-${i}`,
      vote: true,
      withdrawn: false,
      createdAt: null,
    }));
    const [r] = materializeBudgetClose(input);
    expect(r.yes).toEqual({
      count: 1001,
      unknownPowerCount: 1001,
      powerAda: '0.000000',
      sharePercent: null,
    });
    expect(r.responders).toHaveLength(1001);
    expect(JSON.stringify(r)).not.toContain('deleted-response');
  });
  it('rejects duplicate identities, invalid decimals, partial source flags and invalid references', () => {
    const invalid = [
      (x: BudgetCloseCapture) => x.powers.push(x.powers[0]),
      (x: BudgetCloseCapture) => {
        x.powers[0].powerAda = '1e10';
      },
      (x: BudgetCloseCapture) => {
        x.powers[0].powerAda = '-1';
      },
      (x: BudgetCloseCapture) => {
        x.reference.epoch = -1;
      },
      (x: BudgetCloseCapture) => {
        x.reference.capturedAt = 'yesterday';
      },
      (x: BudgetCloseCapture) => x.polls.push(x.polls[0]),
      (x: BudgetCloseCapture) =>
        x.polls[0].responses.push({ ...x.polls[0].responses[0], id: '99' }),
    ];
    for (const change of invalid) {
      const x = closeCapture();
      change(x);
      expect(() => materializeBudgetClose(x)).toThrow();
    }
  });
  it('materializes every poll, including multiple polls belonging to one proposal', () => {
    const input = closeCapture();
    input.polls.push({ ...input.polls[0], pollId: 'another-poll' });
    expect(materializeBudgetClose(input).map((r) => r.pollId)).toHaveLength(2);
  });
  it('is deterministic under response and power order, with unknown and zero powers explicit', () => {
    const input = closeCapture();
    input.powers[0].powerAda = '0';
    input.powers[1].powerAda = null;
    const a = materializeBudgetClose(input);
    input.powers.reverse();
    input.polls[0].responses.reverse();
    expect(materializeBudgetClose(input)).toEqual(a);
    expect(a[0].totalPowerAda).toBe('0.000000');
    expect(a[0].yes.sharePercent).toBeNull();
  });
});
