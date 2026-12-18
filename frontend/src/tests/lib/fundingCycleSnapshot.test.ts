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
  ]) {
    expect(
      fundingCycleSchema.parse({
        ...detail,
        cycle: { ...detail.cycle, snapshot },
      }).cycle,
    ).toHaveProperty('snapshot', snapshot);
  }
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
