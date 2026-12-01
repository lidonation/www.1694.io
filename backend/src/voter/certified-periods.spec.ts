import { describe, expect, it } from 'vitest';
import { certifiedPeriods } from './certified-periods';
import type { ChainCertificate } from './chain-history.types';
const current = { kind: 'drep', drep_id: 'B', source: 'blockfrost' } as const;
export const cert = (
  index: number,
  target: string | null,
  extra = {},
): ChainCertificate => ({
  tx_hash: 'a'.repeat(64),
  cert_index: index,
  tx_index: 0,
  slot: String(100 + index),
  epoch: index,
  timestamp: new Date(1700000000000 + index * 1000).toISOString(),
  event_type: target ? 'delegation' : 'deregistration',
  drep_id: target,
  chain_id: null,
  ...extra,
});
describe('certified delegation periods', () => {
  it('uses deregistration as a real end, not a fictitious delegation period', () => {
    const result = certifiedPeriods(
      [
        cert(0, 'A'),
        cert(1, 'drep_always_abstain'),
        cert(2, 'B'),
        cert(3, null),
      ],
      current,
    );
    expect(
      result.map((p) => [
        p.kind,
        p.start_epoch,
        p.end_epoch,
        p.usable,
        p.is_current,
      ]),
    ).toEqual([
      ['drep', 0, 1, true, false],
      ['always_abstain', 1, 2, true, false],
      ['drep', 2, 3, true, false],
    ]);
  });
  it('retains repeated targets and certificate ordering in the same transaction/slot', () => {
    const result = certifiedPeriods(
      [
        cert(0, 'B'),
        cert(1, 'B', { slot: '100', timestamp: cert(0, 'B').timestamp }),
      ],
      current,
    );
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({
      usable: true,
      end_slot: '100',
      is_current: false,
    });
    expect(result[1]).toMatchObject({ usable: true, is_current: true });
    expect(result[0].id).not.toBe(result[1].id);
  });
  it('does not bridge deregistration to the next registration or claim an unknown open end', () => {
    const result = certifiedPeriods(
      [cert(0, 'A'), cert(1, null), cert(2, 'B')],
      { ...current, drep_id: 'C' },
    );
    expect(result[0].end_epoch).toBe(1);
    expect(result[1]).toMatchObject({
      end: null,
      usable: false,
      is_current: false,
    });
    expect(certifiedPeriods([], current)).toEqual([]);
  });
  it('preserves no confidence and does not require a human DRep', () => {
    expect(
      certifiedPeriods([cert(0, 'drep_always_no_confidence')], {
        kind: 'always_no_confidence',
        drep_id: null,
        source: 'blockfrost',
      })[0],
    ).toMatchObject({ kind: 'always_no_confidence', usable: true });
  });
});
