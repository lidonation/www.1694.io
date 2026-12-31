import { describe, expect, it } from 'vitest';
import record from './data/early-treasury-purposes-2026-12-31.json';

const expectedIds = [
  ...[241, 278, 320, 341, 374, 409, 441, 471, 495].map(
    (epoch) => `mir-treasury-${epoch}-transfer`,
  ),
  ...[242, 247, 278, 298, 300, 322, 341, 374].map(
    (epoch) => `mir-treasury-${epoch}-round`,
  ),
  ...[208, 271, 285, 297].map((epoch) => `mir-reserves-${epoch}-round`),
  'mir-reserves-298-transfer',
];

interface Review {
  readAt: string;
  checkedBy: string | null;
  checkedAt: string | null;
}

const { entries } = record;
const byId = new Map(entries.map((entry) => [entry.id, entry]));

describe('early treasury purposes', () => {
  it('covers the 22 entries of the spec once each', () => {
    expect(entries.map(({ id }) => id).sort()).toEqual([...expectedIds].sort());
  });

  it.each(entries)('$id has a sourced purpose or is left open', (entry) => {
    expect(entry.readAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    for (const { url, supports } of entry.sources) {
      expect(new URL(url).protocol).toBe('https:');
      expect(supports.trim()).not.toBe('');
    }
    if (entry.status === 'sourced') {
      expect(entry.purpose).toBeTruthy();
      expect(entry.sources.length).toBeGreaterThan(0);
    } else {
      expect(['open', 'report-only']).toContain(entry.status);
      expect(entry.purpose).toBeNull();
      expect(entry.catalystFunds).toEqual([]);
    }
  });

  it('gives the October 2021 payment a report link and no purpose of ours', () => {
    const entry = byId.get('mir-reserves-298-transfer');
    expect(entry?.status).toBe('report-only');
    expect(entry?.sources.map(({ url }) => url)).toContain(
      'https://www.adaredemptiontransparency.com/investigative-report.pdf',
    );
    expect(entry?.sources[0].supports).toContain(
      'Commissioned by Input Output',
    );
  });

  it('names no wallet outside the nine transfers', () => {
    const others = entries.filter(
      ({ id }) => !/^mir-treasury-\d+-transfer$/.test(id),
    );
    expect(JSON.stringify(others)).not.toMatch(/(stake|addr)1[0-9a-z]+/);
  });

  it('has a reviewer and a review date together, and no review before the sources were read', () => {
    for (const { checkedBy, checkedAt, readAt } of entries as Review[]) {
      expect(checkedBy === null).toBe(checkedAt === null);
      if (checkedBy === null || checkedAt === null) continue;
      expect(checkedBy.trim()).not.toBe('');
      expect(checkedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(checkedAt >= readAt).toBe(true);
    }
  });
});
