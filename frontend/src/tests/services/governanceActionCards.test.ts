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

test('#500 retains a permission-bearing entity and dated tie, while refusing incomplete attribution', () => {
  const entity = {
    slug: 'example',
    name: 'Example',
    status: 'claimed',
    logo: {
      light: '/images/funding-groups/intersect-0.png',
      dark: '/images/funding-groups/intersect-1.png',
      icon: null,
      permission: 'Official logo use permitted beside the name.',
    },
    tie: { basis: 'public_record', recordedOn: '2026-11-19' },
  };
  const payload = { ...base, identity: { ...base.identity, entity } };
  expect(actionCards.parse(payload).identity.entity).toEqual(entity);
  expect(
    actionCards.safeParse({
      ...payload,
      identity: {
        ...payload.identity,
        entity: { ...entity, logo: { ...entity.logo, permission: '' } },
      },
    }).success,
  ).toBe(false);
  expect(
    actionCards.safeParse({
      ...payload,
      identity: { ...payload.identity, entity: { ...entity, tie: undefined } },
    }).success,
  ).toBe(false);
});
