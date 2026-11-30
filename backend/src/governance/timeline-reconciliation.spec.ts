import { describe, expect, it } from 'vitest';
import {
  compareCoverageRecords,
  coverageDigest,
  coverageManifest,
  describeCoverageFailure,
} from './timeline-reconciliation';
const record = {
  identity: 'claim:1',
  fact: { occurredAt: '2026-01-01T00:00:00Z', source: 'archive' },
};
describe('authoritative export reconciliation', () => {
  it('rejects a deliberately removed required event and same-count substitutions', () => {
    expect(compareCoverageRecords([record], [])).toBe(false);
    expect(
      compareCoverageRecords([record], [{ ...record, identity: 'claim:2' }]),
    ).toBe(false);
    expect(
      compareCoverageRecords(
        [record],
        [{ ...record, fact: { ...record.fact, source: 'invented' } }],
      ),
    ).toBe(false);
    expect(compareCoverageRecords([record], [record])).toBe(true);
  });
  it('rejects duplicates on either side rather than comparing only counts', () => {
    expect(compareCoverageRecords([record, record], [record, record])).toBe(
      false,
    );
  });
  it('uses order-independent canonical JSON, not ingestion id or locale order', () => {
    expect(coverageDigest([record])).toBe(
      coverageDigest([
        {
          identity: record.identity,
          fact: { source: 'archive', occurredAt: record.fact.occurredAt },
        },
      ]),
    );
    const second = {
      identity: 'claim:2',
      fact: { occurredAt: '2026-01-02T00:00:00Z', source: 'archive' },
    };
    expect(coverageDigest([record, second])).toBe(
      coverageDigest([second, record]),
    );
  });
  it('names the failure category without echoing manifest values', () => {
    const invalid = coverageManifest.safeParse({
      version: 1,
      drepId: 'private-looking-value',
    });
    expect(invalid.success).toBe(false);
    const message = describeCoverageFailure(invalid.error);
    expect(message).toMatch(/^Invalid manifest: /);
    expect(message).toContain('network (invalid_value)');
    expect(message).not.toContain('private-looking-value');
    expect(
      describeCoverageFailure(
        Object.assign(new Error('Key (drep_id)=(x) exists'), { code: '23505' }),
      ),
    ).toBe('Error 23505');
    expect(
      describeCoverageFailure(new Error('Coverage network mismatch')),
    ).toBe('Coverage network mismatch');
    expect(describeCoverageFailure('boom')).toBe('Unknown failure');
  });
});
