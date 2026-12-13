import { expect, test, vi } from 'vitest';
import { DrepQueueService } from './drep-queue.service';

const ref = `${'a'.repeat(64)}#0`;
const action = {
  expiration: 10,
  ratified_epoch: null,
  enacted_epoch: null,
  dropped_epoch: null,
  expired_epoch: null,
};

test('the open-action guard reads only the action and the cached epoch', async () => {
  const findWithPoint = vi
    .fn()
    .mockResolvedValueOnce({ action })
    .mockResolvedValueOnce({ action: { ...action, expiration: 8 } })
    .mockResolvedValueOnce(null);
  const fail = () => {
    throw new Error('not part of the open check');
  };
  const service = new DrepQueueService(
    { currentEpoch: () => Promise.resolve(9), open: fail } as never,
    {} as never,
    { findWithPoint, anchor: fail, openActions: fail } as never,
    { readGatewayGovernance: fail, getLatestBlock: fail } as never,
    { answers: fail, details: fail } as never,
  );
  await expect(service.assertOpen(ref)).resolves.toBeUndefined();
  await expect(service.assertOpen(ref)).rejects.toMatchObject({ status: 404 });
  await expect(service.assertOpen(ref)).rejects.toMatchObject({ status: 404 });
  expect(findWithPoint).toHaveBeenCalledWith(ref);
});
