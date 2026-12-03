import { test, expect } from 'vitest';
import { parseCycleSummary } from '@/services/cycleSummary.schema';
import { closed, lump, open } from '@/tests/fixtures/cycleSummary';

test.each([closed, lump, open])(
  'accepts the #371 card contract $kind',
  (data) => {
    expect(parseCycleSummary(data).cards).toEqual(data.cards);
  },
);
test.each(['-1', 'NaN', '1.2', null])(
  'rejects invalid chain amount %s rather than a fabricated figure',
  (amount) => {
    const data = structuredClone(lump);
    (data.cards.lumpSum.received as { value: unknown }).value = amount;
    expect(() => parseCycleSummary(data)).toThrow();
  },
);
test('rejects a nonexistent calendar date for source provenance', () => {
  const data = structuredClone(closed);
  if ('value' in data.cards.returnedToTreasury)
    data.cards.returnedToTreasury.source.readAt = '2026-02-29';
  expect(() => parseCycleSummary(data)).toThrow();
});

test('rejects a missing card', () => {
  expect(() => parseCycleSummary({ ...closed, cards: {} })).toThrow();
});

import { fundingGroupSchema, fundingCycleSchema } from '@/lib/fundingGroups';
import catalogue from '../../../../backend/src/funding-groups/data/catalogue.json';
test('anonymous frame parsing retains the funding model and own step labels needed by summary cards', () => {
  const group = fundingGroupSchema.parse({
    ...catalogue.groups[0],
    cycles: [],
    defaultCycle: null,
  });
  expect(group.fundingModel).toBe(catalogue.groups[0].fundingModel);
  const detail = fundingCycleSchema.parse({
    group: catalogue.groups[0],
    cycle: catalogue.cycles[0],
  });
  expect(detail.cycle.steps).toEqual(
    catalogue.cycles[0].steps.map(({ key, label }) => ({ key, label })),
  );
});

test('still accepts an offset timestamp for source provenance', () => {
  const data = structuredClone(closed);
  if ('value' in data.cards.returnedToTreasury)
    data.cards.returnedToTreasury.source.readAt = '2026-11-19T23:59:59Z';
  expect(parseCycleSummary(data).cards).toEqual(data.cards);
});
