import { describe, expect, it } from 'vitest';
import { calculateTally } from './governance-tally';
import { cyclePollThreshold, pollThresholdFor } from './thresholds';

const base = {
  id: 'a',
  ratified_epoch: null,
  enacted_epoch: null,
  dropped_epoch: null,
  expired_epoch: 600,
};
const blind = {
  epoch: 600,
  parameters: { protocol_major_ver: 10 },
  committeeConfidence: null,
  committeeThreshold: null,
  committeeMembers: null,
  drepDistribution: null,
  poolDistribution: null,
};
const rows = (type: string, description: unknown = null) =>
  Object.fromEntries(
    calculateTally(
      { ...base, governance_type: type, governance_description: description },
      [],
      blind,
    ).tallies.map((t) => [t.body, t]),
  );

describe('threshold service fallbacks', () => {
  it('always gives closed actions a display threshold for every body, SPOs included', () => {
    const hf = rows('hard_fork_initiation');
    expect(hf.drep.threshold).toBeNull();
    expect(hf.drep.fallbackThreshold).toBe(60);
    expect(hf.spo.fallbackThreshold).toBe(51);
    expect(hf.committee.fallbackThreshold).toBeCloseTo(200 / 3);
    const nc = rows('no_confidence');
    expect(nc.drep.fallbackThreshold).toBe(67);
    expect(nc.spo.fallbackThreshold).toBe(51);
    expect(rows('treasury_withdrawals').drep.fallbackThreshold).toBe(67);
    expect(rows('new_constitution').drep.fallbackThreshold).toBe(75);
  });

  it('shows the stricter DRep line for a new committee and 51% for pools', () => {
    const nc = rows('new_committee');
    expect(nc.drep.fallbackThreshold).toBe(67);
    expect(nc.spo.fallbackThreshold).toBe(51);
  });

  it('falls back to the strictest DRep group for an unreadable parameter change', () => {
    expect(rows('parameter_change').drep.fallbackThreshold).toBe(75);
    expect(
      rows('parameter_change', { max_tx_size: 1 }).spo.fallbackThreshold,
    ).toBe(51);
  });

  it('leaves info actions and bootstrap DReps without a line', () => {
    const info = rows('info_action');
    for (const t of Object.values(info))
      expect(t.fallbackThreshold).toBeUndefined();
    const boot = calculateTally(
      { ...base, governance_type: 'treasury_withdrawals' },
      [],
      { ...blind, parameters: { protocol_major_ver: 9 } },
    ).tallies.find((t) => t.body === 'drep');
    expect(boot.fallbackThreshold).toBeUndefined();
  });

  it('never replaces an exact threshold', () => {
    const t = calculateTally(
      { ...base, governance_type: 'treasury_withdrawals' },
      [],
      {
        ...blind,
        parameters: { protocol_major_ver: 10, dvt_treasury_withdrawal: 0.7 },
      },
    ).tallies.find((r) => r.body === 'drep');
    expect(t.threshold).toBe(70);
    expect(t.fallbackThreshold).toBeUndefined();
  });
});

describe('constitutional thresholds on Info Actions', () => {
  const info = (id: string) =>
    calculateTally(
      { ...base, id, governance_type: 'info_action' },
      [],
      blind,
    ).tallies.find((t) => t.body === 'drep');
  it('gives NCL and budget Info Actions a DRep > 50% line on mainnet only', () => {
    const previous = process.env.CARDANO_NETWORK;
    process.env.CARDANO_NETWORK = 'mainnet';
    try {
      const ncl = info(
        'e37104e95d58b59fe229fbfb14316d15f4a1784b4d96f89fddeb911f81eab119#0',
      );
      expect(ncl.fallbackThreshold).toBe(50);
      expect(ncl.availability).toContain('net_change_limit');
      const budget = info(
        'gov_action1u9x73kwufaxa70lfy59g4ynwyrcsaxdcd0gxzzmh67s9fxq4j8hqqk2phgh',
      );
      expect(budget.fallbackThreshold).toBe(50);
      expect(budget.availability).toContain('budget');
      const framework = info(
        'gov_action1a95na44kgedjk3k64ajpfp4p9d9jj3sgzc6tt9nmnkvgj7c9nraqq7g4d2u',
      );
      expect(framework.fallbackThreshold).toBe(51);
      expect(framework.availability).toContain('proposal');
      expect(
        info(
          'gov_action10ueqgzwenxr39le68n0se9peu92r7gm2846xwehh3u0ahc0qd0uqqyljxu5',
        ).fallbackThreshold,
      ).toBe(67);
      const intersect = calculateTally(
        {
          ...base,
          id: 'gov_action1u9x73kwufaxa70lfy59g4ynwyrcsaxdcd0gxzzmh67s9fxq4j8hqqk2phgh',
          governance_type: 'info_action',
        },
        [],
        blind,
      ).tallies;
      expect(
        intersect.find((t) => t.body === 'committee').fallbackThreshold,
      ).toBeCloseTo((5 / 7) * 100);
      expect(
        intersect.find((t) => t.body === 'spo').fallbackThreshold,
      ).toBeUndefined();
      expect(
        info(
          'gov_action1zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz',
        ).fallbackThreshold,
      ).toBeUndefined();
      process.env.CARDANO_NETWORK = 'preview';
      expect(
        info(
          'e37104e95d58b59fe229fbfb14316d15f4a1784b4d96f89fddeb911f81eab119#0',
        ).fallbackThreshold,
      ).toBeUndefined();
    } finally {
      process.env.CARDANO_NETWORK = previous;
    }
  });
});

describe('Ekklesia poll thresholds', () => {
  it('keeps the cycle record value and falls back to the Intersect table', () => {
    expect(
      pollThresholdFor('intersect', 'cardano-budget-2026', {
        percent: 60,
        comparison: 'gt',
        basis: 'x',
      }),
    ).toEqual({ percent: 60, comparison: 'gt' });
    expect(pollThresholdFor('intersect', 'cardano-budget-2026', null)).toEqual({
      percent: 67,
      comparison: 'gte',
    });
    expect(
      pollThresholdFor('intersect', '2025-cardano-budget', { percent: 'x' }),
    ).toEqual({ percent: 50, comparison: 'gt' });
    expect(pollThresholdFor('amaru', 'round-1', null)).toBeNull();
    expect(
      cyclePollThreshold('intersect', 'cardano-budget-2026', null),
    ).toEqual({
      percent: 67,
      comparison: 'gte',
      basis: 'participating DRep stake',
    });
  });
});
