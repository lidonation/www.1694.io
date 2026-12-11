import { expect, test, vi } from 'vitest';
import { DrepService } from './drep.service';

const setup = () => {
  const getEpochParameters = vi.fn();
  const fallback = vi.fn();
  const service = Object.assign(Object.create(DrepService.prototype), {
    blockfrostService: { getEpochParameters },
    drepRepository: { getEpochParams: fallback },
  }) as DrepService;
  return { service, getEpochParameters, fallback };
};

test('reads the current DRep deposit from the chain gateway', async () => {
  const { service, getEpochParameters, fallback } = setup();
  getEpochParameters.mockResolvedValue({ drep_deposit: '713000000' });
  await expect(service.getRegistrationParameters()).resolves.toEqual({
    drep_deposit: '713000000',
  });
  expect(getEpochParameters).toHaveBeenCalledOnce();
  expect(fallback).not.toHaveBeenCalled();
});

test('fails closed without using the database fallback', async () => {
  const { service, getEpochParameters, fallback } = setup();
  getEpochParameters.mockRejectedValue(new Error('offline'));
  await expect(service.getRegistrationParameters()).rejects.toMatchObject({
    status: 503,
  });
  expect(fallback).not.toHaveBeenCalled();
});
