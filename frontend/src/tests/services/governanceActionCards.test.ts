import { expect, test } from 'vitest';
import { actionCards } from '@/services/requests/governanceActionCards.contract';
import fixture from '../../../cypress/fixtures/governance-action-cards.json';
const base = {
  treasury: null,
  origin: { kind: 'none', proposals: [], mandates: [] },
  anchor: {
    url: null,
    hash: null,
    state: null,
    abstract: null,
    motivation: null,
    rationale: null,
  },
  identity: {
    txHash: 'a'.repeat(64),
    certIndex: 0,
    depositLovelace: null,
    depositState: 'unknown',
    depositReturnAddress: null,
    entity: null,
  },
};
test('retains the record card contract without manufacturing zeros or origin', () => {
  expect(actionCards.parse(base)).toEqual(base);
  expect(
    actionCards.safeParse({
      ...base,
      identity: { ...base.identity, depositLovelace: '-1' },
    }).success,
  ).toBe(false);
  expect(
    actionCards.safeParse({
      ...base,
      anchor: { ...base.anchor, state: 'verified' },
    }).success,
  ).toBe(false);
});

test('all production fixture records satisfy the card contract without replacing evidence', () => {
  for (const c of fixture.cases) {
    const parsed = actionCards.parse(c.record);
    expect(parsed.anchor).toEqual(c.record.anchor);
    expect(parsed.identity).toEqual(c.record.identity);
  }
});

test('a group logo without an icon, as Intersect is catalogued, is a valid record', () => {
  const mandate = fixture.cases.find((c) => c.name === 'mandate')!.record.origin
    .mandates[0];
  expect(mandate.group.logo.icon).toBeNull();
  expect(
    actionCards.safeParse({
      ...base,
      origin: { kind: 'linked', proposals: [], mandates: [mandate] },
    }).success,
  ).toBe(true);
});

test('older API payloads default unpublished narrative to null', () => {
  const oldAnchor = { url: null, hash: null, state: null, abstract: null };
  expect(actionCards.parse({ ...base, anchor: oldAnchor }).anchor).toEqual(
    base.anchor,
  );
});
