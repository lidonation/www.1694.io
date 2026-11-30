import { describe, expect, it } from 'vitest';
import {
  TIMELINE_COVERAGE_SOURCES,
  type TimelineSourceCoverage,
} from '../common/timeline-coverage.contract';
import {
  aggregateTimelineCoverage,
  timelineCoverageNetwork,
} from './timeline-coverage';

const now = Date.parse('2026-11-30T09:00:00Z');
const rows = (): TimelineSourceCoverage[] =>
  TIMELINE_COVERAGE_SOURCES.map((source) => ({
    source,
    state: 'verified',
    range_basis: 'first_registration',
    from_epoch: 10,
    through_epoch: 20,
    through_slot: '1000',
    through_hash: 'a'.repeat(64),
    successful_at: new Date(now),
  }));
describe('whole-record coverage independent of optional details', () => {
  it('never substitutes request/worker time for absent source evidence', () => {
    for (const source of TIMELINE_COVERAGE_SOURCES) {
      expect(
        aggregateTimelineCoverage(
          rows().filter((row) => row.source !== source),
          10,
          20,
          false,
          now,
        ),
      ).toMatchObject({
        state: 'unknown',
        updatedAt: null,
        throughEpoch: null,
        stale: null,
      });
    }
  });
  it('revoked or shortened history prevents completeness', () => {
    for (const patch of [{ state: 'revoked' as const }, { from_epoch: 11 }]) {
      const evidence = rows();
      Object.assign(evidence[0], patch);
      expect(
        aggregateTimelineCoverage(evidence, 10, 20, false, now).state,
      ).toBe('incomplete');
    }
    expect(aggregateTimelineCoverage(rows(), null, 20, false, now).state).toBe(
      'unknown',
    );
  });
  it('uses the weakest source timestamp and epoch, with exact stale boundaries', () => {
    const evidence = rows();
    evidence[0].successful_at = new Date(now - 86400000);
    evidence[1].through_epoch = 19;
    expect(
      aggregateTimelineCoverage(evidence, 10, 20, false, now),
    ).toMatchObject({
      state: 'complete',
      updatedAt: '2026-11-29T09:00:00.000Z',
      throughEpoch: 19,
      stale: false,
    });
    expect(
      aggregateTimelineCoverage(evidence, 10, 20, false, now + 1).stale,
    ).toBe(true);
    expect(aggregateTimelineCoverage(evidence, 10, 21, false, now).stale).toBe(
      true,
    );
    evidence[0].successful_at = new Date(now + 1);
    expect(aggregateTimelineCoverage(evidence, 10, 20, false, now).state).toBe(
      'unknown',
    );
  });
  it('automatic options require the earliest delegation, both directions and stake boundaries', () => {
    const evidence = rows()
      .map((row) => ({ ...row, range_basis: 'earliest_delegation' as const }))
      .filter((row) =>
        ['delegation', 'undelegation', 'stake_changes'].includes(row.source),
      );
    expect(aggregateTimelineCoverage(evidence, 10, 20, true, now).state).toBe(
      'complete',
    );
    expect(
      aggregateTimelineCoverage(evidence.slice(1), 10, 20, true, now).state,
    ).toBe('unknown');
  });
  it('does not serialize operator diagnostics or any note-specific status', () => {
    const serialized = JSON.stringify(
      aggregateTimelineCoverage(rows(), 10, 20, false, now),
    );
    for (const secret of ['note', 'count', 'source', 'hash', 'revoked'])
      expect(serialized).not.toContain(secret);
  });
  it('rejects conflicting canonical hashes at the same through slot', () => {
    const evidence = rows();
    evidence[0].through_hash = 'b'.repeat(64);
    expect(aggregateTimelineCoverage(evidence, 10, 20, false, now).state).toBe(
      'unknown',
    );
  });
  it('rejects alias conflicts and coverage beyond a rolled-back epoch', () => {
    expect(
      aggregateTimelineCoverage([...rows(), rows()[0]], 10, 20, false, now)
        .state,
    ).toBe('unknown');
    expect(aggregateTimelineCoverage(rows(), 10, 19, false, now).state).toBe(
      'unknown',
    );
  });
  it('reads coverage only for an explicit supported network', () => {
    expect(timelineCoverageNetwork('preview')).toBe('preview');
    expect(timelineCoverageNetwork('mainnet')).toBe('mainnet');
    for (const value of [undefined, '', 'Mainnet', 'preprod', ' preview'])
      expect(timelineCoverageNetwork(value)).toBeNull();
  });
});
