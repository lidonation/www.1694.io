import { expect, test } from 'vitest';
import { choose, chooseRole, mapChoices } from './selection';

const mapping = { question: 2, options: { yes: 2, no: 0, abstain: 1 } };
const linked = { ...mapping, txHash: 'linked', index: 0, roles: [0, 3] };
const pinned = { ...linked, txHash: 'pinned' };
const platform = { ...linked, txHash: 'platform' };

test('requires a unique exact mapping and preserves on-chain indices', () => {
  expect(mapChoices(2, [' no ', 'ABSTAIN', 'Yes'])).toEqual(mapping);
  expect(mapChoices(0, ['Yes', 'No', 'Abstain', 'Yes'])).toBeNull();
  expect(mapChoices(0, ['Yes', 'No'])).toBeNull();
});
test('prefers linked, then pinned, then platform', () => {
  expect(choose(linked, pinned, platform).stakeholder.source).toBe('linked');
  expect(choose(null, pinned, platform).stakeholder.source).toBe('pinned');
  expect(choose(null, null, platform).stakeholder.source).toBe('platform');
});
test('keeps DRep-only links while Stakeholders wait for their own survey', () => {
  const drep = { ...linked, roles: [0] };
  expect(choose(drep, pinned, null)).toMatchObject({
    drep: { source: 'linked' },
    stakeholder: null,
  });
  expect(choose(drep, pinned, platform)).toMatchObject({
    drep: { source: 'linked' },
    stakeholder: { source: 'platform' },
  });
});

test('selects by role and uses the platform fallback when an action link excludes it', () => {
  const roles = { ...platform, roles: [1, 2] };
  expect(chooseRole(1, linked, pinned, roles)).toMatchObject({
    txHash: 'platform',
    source: 'platform',
  });
  expect(chooseRole(1, null, { ...pinned, roles: [1] }, roles)).toMatchObject({
    txHash: 'pinned',
    source: 'pinned',
  });
  expect(chooseRole(2, { ...linked, roles: [2] }, pinned, roles)).toMatchObject(
    { txHash: 'linked', source: 'linked' },
  );
  expect(chooseRole(1, linked, pinned, null)).toBeNull();
});
