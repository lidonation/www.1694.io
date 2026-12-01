import { describe, expect, it } from 'vitest';
import { aggregateImpact, type ImpactSnapshot } from './impact-aggregates';
import type { ChainCertificate } from './chain-history.types';
const cert = (epoch: number, drep_id: string | null): ChainCertificate => ({
  epoch,
  drep_id,
  chain_id: drep_id ? drep_id.repeat(56).slice(0, 56) : null,
  event_type: drep_id ? 'delegation' : 'deregistration',
  tx_hash: String(epoch).repeat(64).slice(0, 64),
  cert_index: 0,
  tx_index: 0,
  slot: String(epoch * 100),
  timestamp: '2026-01-01T00:00:00Z',
});
function fixture(): ImpactSnapshot {
  return {
    network: 'preview',
    block_hash: '1'.repeat(64),
    slot: '1000',
    epoch: 10,
    certificates: [cert(1, 'a'), cert(4, 'b')],
    actions: [
      {
        tx_hash: 'a'.repeat(64),
        index: 0,
        type: 'treasury_withdrawals',
        ratified: 6,
        enacted: 7,
        expired: null,
        dropped: null,
        expiration: 8,
        lovelace: '900719925474099300001',
      },
    ],
    votes: [
      {
        action: `${'a'.repeat(64)}#0`,
        drep_id: 'b',
        chain_id: 'b'.repeat(56),
        tx_hash: '2'.repeat(64),
        index: 0,
        tx_index: 0,
        slot: '400',
        epoch: 4,
        timestamp: '2026-01-01T00:00:00Z',
        vote: 'yes',
      },
      {
        action: `${'a'.repeat(64)}#0`,
        drep_id: 'b',
        chain_id: 'b'.repeat(56),
        tx_hash: '3'.repeat(64),
        index: 0,
        tx_index: 0,
        slot: '500',
        epoch: 5,
        timestamp: '2026-01-02T00:00:00Z',
        vote: 'no',
      },
      {
        action: `${'a'.repeat(64)}#0`,
        drep_id: 'b',
        chain_id: 'b'.repeat(56),
        tx_hash: '4'.repeat(64),
        index: 0,
        tx_index: 0,
        slot: '600',
        epoch: 6,
        timestamp: '2026-01-03T00:00:00Z',
        vote: 'yes',
      },
    ],
  };
}
describe('boundary Impact aggregates', () => {
  it('uses the last vote before ratification, exact amounts and seven zero-filled rows', () => {
    const result = aggregateImpact(fixture());
    expect(result.byType).toHaveLength(7);
    expect(
      result.byType?.find((r) => r.type === 'treasury_withdrawals'),
    ).toMatchObject({ no: 1, yes: 0, total: 1 });
    expect(result.treasury?.no).toEqual({
      lovelace: '900719925474099300001',
      count: 1,
    });
    expect(result.treasury?.total).toEqual(result.treasury?.no);
  });
  it('counts once under B, never A, including a move in the ratification epoch only after the boundary', () => {
    const s = fixture();
    s.certificates.push(cert(6, 'a'));
    expect(aggregateImpact(s, 'a').byType?.every((r) => r.total === 0)).toBe(
      true,
    );
    expect(aggregateImpact(s, 'b').treasury?.total.count).toBe(1);
  });
  it.each(['expired', 'dropped'] as const)(
    'uses the %s boundary, open actions follow today and are not treasury',
    (key) => {
      const s = fixture();
      s.actions[0].ratified = null;
      s.actions[0].enacted = null;
      s.actions[0][key] = 4;
      expect(
        aggregateImpact(s, 'a').byType?.find(
          (r) => r.type === 'treasury_withdrawals',
        )?.noVote,
      ).toBe(1);
      s.actions[0][key] = null;
      s.actions[0].expiration = 12;
      expect(
        aggregateImpact(s, 'b').byType?.find(
          (r) => r.type === 'treasury_withdrawals',
        )?.yes,
      ).toBe(1);
      expect(aggregateImpact(s).treasury?.total.count).toBe(0);
    },
  );
  it.each([null, 'drep_always_abstain', 'drep_always_no_confidence'])(
    'excludes %s at the boundary',
    (target) => {
      const s = fixture();
      const c = cert(5, target);
      c.chain_id = null;
      s.certificates.push(c);
      expect(aggregateImpact(s).byType?.every((r) => r.total === 0)).toBe(true);
      expect(aggregateImpact(s).treasury?.total.count).toBe(0);
    },
  );
  it('withholds both cards when a closed boundary is missing, treasury only for a missing amount', () => {
    const s = fixture();
    s.actions[0].ratified = null;
    expect(aggregateImpact(s)).toMatchObject({
      byType: null,
      treasury: null,
      byTypeReason: 'action_boundaries_unavailable',
    });
    s.actions[0].ratified = 6;
    s.actions[0].lovelace = null;
    expect(aggregateImpact(s)).toMatchObject({
      treasury: null,
      treasuryReason: 'treasury_amounts_unavailable',
    });
    expect(aggregateImpact(s).byType).toHaveLength(7);
  });
  it('keeps independently complete treasury available when a non-treasury boundary is unknown', () => {
    const s = fixture();
    s.actions.push({
      ...s.actions[0],
      tx_hash: 'f'.repeat(64),
      type: 'info_action',
      ratified: null,
      enacted: null,
      expiration: null,
    });
    const result = aggregateImpact(s);
    expect(result.byType).toBeNull();
    expect(result.byTypeReason).toBe('action_boundaries_unavailable');
    expect(result.treasury?.no.count).toBe(1);
    expect(result.treasuryReason).toBeNull();
  });
  it('preserves the monetary partition for bounded seeded large-value samples', () => {
    let seed = 456n;
    for (let i = 0; i < 40; i++) {
      seed = (seed * 48271n) % 2147483647n;
      const s = fixture();
      s.actions[0].lovelace = (seed * 10n ** 20n + seed).toString();
      const t = aggregateImpact(s).treasury;
      expect(
        BigInt(t.yes.lovelace) +
          BigInt(t.no.lovelace) +
          BigInt(t.abstainedOrNoVote.lovelace),
      ).toBe(BigInt(t.total.lovelace));
      expect(t.yes.count + t.no.count + t.abstainedOrNoVote.count).toBe(
        t.total.count,
      );
    }
  });
  it('combines abstention and no vote without float loss and keeps all four by-type counts', () => {
    const s = fixture();
    s.votes = [];
    expect(aggregateImpact(s).treasury?.abstainedOrNoVote).toEqual({
      lovelace: '900719925474099300001',
      count: 1,
    });
    s.votes = fixture().votes.slice(0, 1);
    s.votes[0].vote = 'abstain';
    expect(
      aggregateImpact(s).byType?.find((r) => r.type === 'treasury_withdrawals')
        ?.abstain,
    ).toBe(1);
  });
});
