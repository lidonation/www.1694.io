import { expect, test } from 'vitest';
import { choose, chooseRole, mapChoices } from './selection';

const mapping = { question: 2, options: { yes: 2, no: 0, abstain: 1 } };
const linked = { ...mapping, txHash: 'linked', index: 0, roles: [0, 3] };
const platform = { ...linked, txHash: 'platform' };

test('requires a unique exact mapping and preserves on-chain indices', () => {
  expect(mapChoices(2, [' no ', 'ABSTAIN', 'Yes'])).toEqual(mapping);
  expect(mapChoices(0, ['Yes', 'No', 'Abstain', 'Yes'])).toBeNull();
  expect(mapChoices(0, ['Yes', 'No'])).toBeNull();
});
test('prefers a linked survey over the platform survey', () => {
  expect(choose(linked, platform).stakeholder.source).toBe('linked');
  expect(choose(null, platform).stakeholder.source).toBe('platform');
});
test('keeps DRep-only links while Stakeholders wait for their own survey', () => {
  const drep = { ...linked, roles: [0] };
  expect(choose(drep, null)).toMatchObject({
    drep: { source: 'linked' },
    stakeholder: null,
  });
  expect(choose(drep, platform)).toMatchObject({
    drep: { source: 'linked' },
    stakeholder: { source: 'platform' },
  });
});

test('selects by role and uses the platform fallback when an action link excludes it', () => {
  const roles = { ...platform, roles: [1, 2] };
  expect(chooseRole(1, linked, roles)).toMatchObject({
    txHash: 'platform',
    source: 'platform',
  });
  expect(chooseRole(2, { ...linked, roles: [2] }, roles)).toMatchObject({
    txHash: 'linked',
    source: 'linked',
  });
  expect(chooseRole(1, linked, null)).toBeNull();
});
