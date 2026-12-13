import { expect, test } from 'vitest';
import type { Action } from './action-survey.store';
import { BatchGuard, batchTtl, dueDefinitions } from './survey-publisher';

test('a definition batch cannot stay valid into the next epoch', () => {
  const tip = { slot: 10_000, time: 1_800_000_000 };
  expect(batchTtl(tip, tip.time + 86_400)).toBe(10_300);
  expect(batchTtl(tip, tip.time + 100)).toBe(10_099);
  expect(batchTtl(tip, tip.time + 1)).toBeNull();
});

test('waits one batch TTL after start before building', () => {
  const guard = new BatchGuard();
  expect(guard.blocks(1_000, 1_000)).toBe(true);
  expect(guard.blocks(1_300, 1_301)).toBe(true);
  expect(guard.blocks(1_301, 1_301)).toBe(false);
});

test('a submitted batch blocks until the tip and the gateway read are past its TTL', () => {
  const guard = new BatchGuard();
  guard.blocks(0, 0);
  guard.submitted(2_000);
  expect(guard.blocks(1_999, 2_500)).toBe(true);
  expect(guard.blocks(2_001, 1_990)).toBe(true);
  expect(guard.blocks(2_001, 2_001)).toBe(false);
});

const candidate = (roles: number[]) => ({
  txHash: 'a'.repeat(64),
  index: 0,
  roles,
  question: 0,
  options: { yes: 0, no: 1, abstain: 2 },
});
const action = (over: Partial<Action> = {}): Action => ({
  id: 'gov_action1x',
  ref: `${'b'.repeat(64)}#0`,
  expiry: 9,
  grace_open: false,
  anchor_pending: false,
  linked: null,
  platform: null,
  extension: null,
  published: false,
  extension_published: false,
  ...over,
});

test('owes a definition only to actions without one on chain', () => {
  expect(dueDefinitions([action()]).due).toEqual([
    { action: action(), extension: false },
  ]);
  expect(
    dueDefinitions([
      action({ published: true, platform: candidate([0, 1, 2, 3]) }),
    ]).due,
  ).toEqual([]);
});

test('a landed definition the gateway does not count is stuck, never republished', () => {
  expect(dueDefinitions([action({ published: true })])).toEqual({
    due: [],
    stuck: 1,
  });
});

test('an older DRep/Stakeholder-only definition is extended for SPO and CC', () => {
  const old = action({ published: true, platform: candidate([0, 3]) });
  expect(dueDefinitions([old]).due).toEqual([{ action: old, extension: true }]);
});
