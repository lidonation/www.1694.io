import { expect, test } from 'vitest';
import { fundingCycleSchema } from '@/lib/fundingGroups';
import catalogue from '../../../../backend/src/funding-groups/data/catalogue.json';

test('the server seed preserves explicit pending and recorded cycle snapshots', () => {
  const detail = { group: catalogue.groups[0], cycle: catalogue.cycles[0] };
  for (const snapshot of [
    null,
    {
      id: 'close-1',
      epoch: 600,
      capturedAt: '2026-11-19T00:00:00Z',
      source: 'Ledger',
    },
    {
      id: 'ekklesia-snapshot-1',
      capturedAt: '2026-11-26T12:00:00.000Z',
      source: 'ekklesia',
      certifiedAt: '2026-11-26T11:00:00.000Z',
      certifiedVersion: 1,
      fingerprint: 'a'.repeat(64),
      powers: 'powers_missing',
    },
    {
      id: 'ekklesia-snapshot-2',
      capturedAt: '2026-11-26T12:00:00.000Z',
      source: 'ekklesia',
      basis: 'certified',
      certifiedAt: '2026-11-26T11:00:00.000Z',
      certifiedVersion: 1,
      fingerprint: 'c'.repeat(64),
      powers: 'historical',
    },
    {
      capturedAt: '2026-12-18T09:00:00.000Z',
      source: 'ekklesia',
      basis: 'legacy-final',
      resultsUpdatedAt: '2025-05-08T09:15:47.730Z',
      fingerprint: 'b'.repeat(64),
      powers: 'historical',
    },
  ]) {
    expect(
      fundingCycleSchema.parse({
        ...detail,
        cycle: { ...detail.cycle, snapshot },
      }).cycle,
    ).toHaveProperty('snapshot', snapshot);
  }
});

test('a historical-final Ekklesia snapshot cannot claim a certification or captured powers', () => {
  const detail = { group: catalogue.groups[0], cycle: catalogue.cycles[0] };
  const legacy = {
    capturedAt: '2026-12-18T09:00:00.000Z',
    source: 'ekklesia',
    basis: 'legacy-final',
    resultsUpdatedAt: null,
    fingerprint: 'b'.repeat(64),
    powers: 'historical',
  };
  for (const snapshot of [
    { ...legacy, powers: 'captured' },
    { ...legacy, basis: 'certified' },
  ])
    expect(
      fundingCycleSchema.safeParse({
        ...detail,
        cycle: { ...detail.cycle, snapshot },
      }).success,
    ).toBe(false);
});

test('a certified Ekklesia snapshot must carry a SHA-256 fingerprint', () => {
  const detail = { group: catalogue.groups[0], cycle: catalogue.cycles[0] };
  expect(
    fundingCycleSchema.safeParse({
      ...detail,
      cycle: {
        ...detail.cycle,
        snapshot: {
          id: 'ekklesia-snapshot-1',
          capturedAt: '2026-11-26T12:00:00.000Z',
          source: 'ekklesia',
          certifiedAt: '2026-11-26T11:00:00.000Z',
          certifiedVersion: 1,
          fingerprint: 'not-a-digest',
          powers: 'captured',
        },
      },
    }).success,
  ).toBe(false);
});
