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
  ]) {
    expect(
      fundingCycleSchema.parse({
        ...detail,
        cycle: { ...detail.cycle, snapshot },
      }).cycle,
    ).toHaveProperty('snapshot', snapshot);
  }
});
