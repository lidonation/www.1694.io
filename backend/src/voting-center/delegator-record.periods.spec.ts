import { describe, expect, it } from 'vitest';
import type { ChainCertificate } from '../voter/chain-history.types';
import { delegationPeriods } from './delegator-record.service';

const cert = (
  slot: number,
  drep: string | null,
  event: ChainCertificate['event_type'] = 'delegation',
): ChainCertificate => ({
  tx_hash: slot.toString(16).padStart(64, '0'),
  cert_index: 0,
  slot: String(slot),
  epoch: Math.floor(slot / 100),
  timestamp: '2026-12-01T00:00:00.000Z',
  event_type: event,
  drep_id: drep,
  chain_id: drep && !drep.startsWith('drep_always') ? 'ab'.repeat(28) : null,
});

describe('delegation periods', () => {
  it('keeps a repeated delegation to the same DRep in one period', () => {
    const periods = delegationPeriods([
      cert(100, 'drep_a'),
      cert(300, 'drep_a'),
      cert(500, 'drep_b'),
    ]);
    expect(
      periods.map((p) => [
        p.drep,
        p.start.slot,
        p.end?.slot ?? null,
        p.toEpoch,
      ]),
    ).toEqual([
      ['drep_b', '500', null, null],
      ['drep_a', '100', '500', 5],
    ]);
  });

  it('ends a period at deregistration or an automatic option', () => {
    const periods = delegationPeriods([
      cert(100, 'drep_a'),
      cert(200, null, 'deregistration'),
      cert(300, 'drep_a'),
      cert(400, 'drep_always_abstain'),
      cert(500, 'drep_a'),
    ]);
    expect(periods.map((p) => [p.start.slot, p.end?.slot ?? null])).toEqual([
      ['500', null],
      ['300', '400'],
      ['100', '200'],
    ]);
  });
});
