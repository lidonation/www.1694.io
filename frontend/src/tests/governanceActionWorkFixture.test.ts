import { expect, test } from 'vitest';
import stored from '../../cypress/fixtures/governance-action-work.json';
import { governanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';
import { actionWork } from '@/services/requests/governanceActionWork.contract';
import { actionWorkFixture } from '@/dev/fixtures/actionWork';
import { trackedTreasury } from '@/dev/fixtures/treasuryTracking';

const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

test('the browser tests read the same funded action and work as the component tests', () => {
  expect(stored.work).toEqual(plain(actionWorkFixture()));
  expect(stored.record.treasury).toEqual(plain(trackedTreasury('stablecoin')));
  expect(stored.record.id).toBe(stored.work.id);
  expect(actionWork.safeParse(stored.work).success).toBe(true);
  const record = governanceActionDetailRecord.parse(stored.record);
  expect([record.status, record.type]).toEqual([
    'enacted',
    'treasury-withdrawal',
  ]);
});
