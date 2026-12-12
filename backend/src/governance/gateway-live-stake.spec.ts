import { expect, test, vi } from 'vitest';
import {
  liveStakeFor,
  loadLiveStake,
  networkLiveStake,
} from './gateway-live-stake';

const as_of = '2026-12-12T02:25:00Z';
const drep = 'drep_always_no_confidence';

test('retains known zero, previous epoch and the separate abstain snapshot', async () => {
  const gateway = {
    readGatewayLiveStake: vi.fn().mockResolvedValue({
      dreps: {
        [drep]: {
          lovelace: '0',
          as_of,
          epoch: 5,
          previous_epoch: { lovelace: '2500000', as_of, epoch: 4 },
        },
      },
      network_total: {
        lovelace: '4000000',
        as_of,
        always_abstain_snapshot: { lovelace: '2000000', epoch: 4 },
      },
    }),
  };
  const [first, second] = await Promise.all([
    loadLiveStake(gateway),
    loadLiveStake(gateway),
  ]);
  expect(gateway.readGatewayLiveStake).toHaveBeenCalledTimes(1);
  expect(first).toBe(second);
  expect(liveStakeFor(first, drep)?.lovelace).toBe('0');
  expect(liveStakeFor(first, drep)?.previous_epoch?.epoch).toBe(4);
  expect(liveStakeFor(first, 'unknown')).toBeNull();
  expect(networkLiveStake(first)).toEqual({
    totalLiveStake: 4,
    totalLiveStakeAsOf: as_of,
    totalLiveStakeAlwaysAbstainSnapshot: { lovelace: '2000000', epoch: 4 },
  });
});

test('does not convert a missing projection into a zero balance', async () => {
  const gateway = {
    readGatewayLiveStake: vi.fn().mockRejectedValue(new Error('offline')),
  };
  expect(networkLiveStake(await loadLiveStake(gateway))).toEqual({
    totalLiveStake: null,
  });
});
