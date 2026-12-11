import type { DataSource } from 'typeorm';
import { expect, test, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { GatewayActions } from '../governance/gateway-actions';
import { ActionSurveysService } from './action-surveys.service';

const ref = `${'a'.repeat(64)}#0`;
const db = {
  transaction: (_level: string, run: (m: unknown) => unknown) =>
    run({ query: () => Promise.resolve([]) }),
} as unknown as DataSource;
const gateway = {
  openActions: () => Promise.resolve([]),
  findWithPoint: () => Promise.resolve(null),
} as unknown as GatewayActions;

test('public reads share one chain-tip lookup instead of one per request', async () => {
  const getLatestBlock = vi
    .fn()
    .mockRejectedValueOnce(new Error('provider down'))
    .mockResolvedValue({ slot: 10, epoch: 5 });
  const service = new ActionSurveysService(
    db,
    { getLatestBlock } as unknown as BlockfrostService,
    gateway,
  );
  await expect(service.read(ref)).rejects.toThrow('provider down');
  await Promise.all(
    [1, 2, 3].map(() =>
      expect(service.read(ref)).rejects.toMatchObject({ status: 404 }),
    ),
  );
  await expect(service.read(ref)).rejects.toMatchObject({ status: 404 });
  expect(getLatestBlock).toHaveBeenCalledTimes(2);
});

test('the cached tip serves its slot without another chain lookup', async () => {
  const getLatestBlock = vi.fn().mockResolvedValue({ slot: 10, epoch: 5 });
  const service = new ActionSurveysService(
    db,
    { getLatestBlock } as unknown as BlockfrostService,
    gateway,
  );
  await expect(service.currentEpoch()).resolves.toBe(5);
  await expect(service.currentSlot()).resolves.toBe(10);
  expect(getLatestBlock).toHaveBeenCalledTimes(1);
});
