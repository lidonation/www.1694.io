import { HttpException } from '@nestjs/common';
import { expect, test, vi } from 'vitest';
import type { Action } from './action-survey.store';
import {
  BatchGuard,
  batchTtl,
  dueDefinitions,
  SurveyPublisher,
} from './survey-publisher';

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

test('presentation uploads are kept until their batch reaches the chain', async () => {
  const submitTransaction = vi
    .fn()
    .mockRejectedValueOnce(new Error('provider down'))
    .mockResolvedValue('h'.repeat(64));
  const publisher = new SurveyPublisher(
    ...([
      null,
      { get: () => 'true' },
      null,
      {
        getTransaction: () =>
          Promise.reject(new HttpException('Not found', 404)),
        submitTransaction,
      },
      null,
      null,
      null,
      null,
    ] as unknown as ConstructorParameters<typeof SurveyPublisher>),
  );
  const internals = publisher as unknown as {
    cids: Map<string, string>;
    build: () => Promise<unknown>;
  };
  internals.cids.set('a#0', 'cid');
  internals.build = () =>
    Promise.resolve({ hash: 'h'.repeat(64), cbor: '00', refs: ['a#0'] });
  await publisher.publish();
  expect(internals.cids.get('a#0')).toBe('cid');
  await publisher.publish();
  expect(internals.cids.has('a#0')).toBe(false);
  expect(submitTransaction).toHaveBeenCalledTimes(2);
});

test('checks for due polls every 5 minutes, one run at a time', () => {
  const publish = Object.getOwnPropertyDescriptor(
    SurveyPublisher.prototype,
    'publish',
  )?.value as object;
  expect(Reflect.getMetadata('SCHEDULE_CRON_OPTIONS', publish)).toMatchObject({
    cronTime: '0 */5 * * * *',
    waitForCompletion: true,
  });
});
