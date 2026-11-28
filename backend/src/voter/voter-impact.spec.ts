import { describe, expect, it } from 'vitest';
import { buildImpactPeriods, type ImpactEvent } from './voter-impact';

const current = { kind: 'drep', drep_id: 'B', source: 'blockfrost' } as const;
const event = (
  id: string,
  drep_id: string,
  day: number,
  extra = {},
): ImpactEvent => ({
  id,
  drep_id,
  event_type: 'delegation',
  timestamp: `2026-01-${String(day).padStart(2, '0')}T00:00:00Z`,
  epoch: day,
  slot: String(day * 100),
  tx_hash: `tx${id}`,
  chain_id: null,
  drep_name: null,
  ...extra,
});
describe('observed impact periods', () => {
  it('closes A at B, preserves repeated delegations and marks only the latest current period', () => {
    const periods = buildImpactPeriods(
      [event('1', 'A', 10), event('2', 'B', 11), event('3', 'B', 12)],
      current,
    );
    expect(
      periods.map((p) => [p.drep_id, p.end, p.is_current, p.usable]),
    ).toEqual([
      ['A', '2026-01-11T00:00:00.000Z', false, true],
      ['B', '2026-01-12T00:00:00.000Z', false, true],
      ['B', null, true, true],
    ]);
  });
  it('ends a period at a real stop rather than bridging a gap until the next delegation', () => {
    const periods = buildImpactPeriods(
      [
        event('1', 'A', 10),
        event('stop', 'A', 11, { event_type: 'undelegation' }),
        event('2', 'B', 12),
      ],
      current,
    );
    expect(periods[0]).toMatchObject({
      end: '2026-01-11T00:00:00.000Z',
      end_epoch: 11,
      usable: true,
      is_current: false,
    });
  });

  it('does not treat a historical target as the current target', () => {
    const [period] = buildImpactPeriods([event('1', 'A', 10)], current);
    expect(period).toMatchObject({
      is_current: false,
      usable: false,
      end: null,
    });
  });
  it('does not turn a synthetic sync-time stop into a chain boundary', () => {
    const periods = buildImpactPeriods(
      [
        event('1', 'A', 10),
        event('stop', 'A', 11, {
          event_type: 'undelegation',
          epoch: 0,
          slot: '0',
          tx_hash: 'synthetic-stop',
        }),
        event('2', 'B', 12),
      ],
      current,
    );
    expect(periods[0].usable).toBe(false);
    expect(periods[1].usable).toBe(true);
  });
  it('returns automatic periods with their kind and no invented human DRep', () => {
    const [period] = buildImpactPeriods(
      [event('1', 'drep_always_abstain', 10)],
      { kind: 'always_abstain', drep_id: null, source: 'blockfrost' },
    );
    expect(period).toMatchObject({ kind: 'always_abstain', is_current: true });
  });
  it('leaves missing and invalid chain times unusable; no history is not proof of never-delegated', () => {
    expect(buildImpactPeriods([], current)).toEqual([]);
    expect(
      buildImpactPeriods([event('1', 'B', 10, { timestamp: null })], current)[0]
        .usable,
    ).toBe(false);
    expect(
      buildImpactPeriods([event('1', 'B', 10, { slot: '0' })], current)[0]
        .usable,
    ).toBe(false);
  });
});
