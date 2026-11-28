import { beforeEach, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import type { ExecutionContext } from '@nestjs/common';
import { MetadataRateGuard } from './metadata-rate.guard';
const store = vi.hoisted(() => ({
  eval: vi.fn(),
  disconnect: vi.fn(),
  on: vi.fn(),
}));
vi.mock('ioredis', () => ({
  default: class {
    constructor() {
      return store;
    }
  },
}));
const setHeader = vi.fn();
const context = (stakeKey?: string) =>
  ({
    switchToHttp: () => ({
      getRequest: () => ({ user: stakeKey ? { stakeKey } : undefined }),
      getResponse: () => ({ setHeader }),
    }),
  }) as unknown as ExecutionContext;
beforeEach(() => {
  store.eval.mockReset();
  setHeader.mockReset();
});
it('denies missing identity without touching the store', async () => {
  const guard = new MetadataRateGuard(new ConfigService());
  await expect(guard.canActivate(context())).rejects.toMatchObject({
    status: 401,
  });
  expect(store.eval).not.toHaveBeenCalled();
});
it('allows 10 requests per minute across replicas, returns 429 thereafter', async () => {
  const guard = new MetadataRateGuard(new ConfigService());
  store.eval
    .mockResolvedValueOnce([10, 60000])
    .mockResolvedValueOnce([11, 12345]);
  expect(await guard.canActivate(context('stake1'))).toBe(true);
  await expect(guard.canActivate(context('stake1'))).rejects.toMatchObject({
    status: 429,
  });
  // Retry-After reports the time left in the current window, not the full window.
  expect(setHeader).toHaveBeenCalledWith('Retry-After', '13');
  expect(store.eval.mock.calls[0][1]).toBe(1);
  expect(store.eval.mock.calls[0][2]).toBe(store.eval.mock.calls[1][2]);
  expect(store.eval.mock.calls[0][2]).not.toContain('stake1');
});
it('fails closed on a malformed limiter reply', async () => {
  store.eval.mockResolvedValueOnce(11);
  await expect(
    new MetadataRateGuard(new ConfigService()).canActivate(context('stake1')),
  ).rejects.toMatchObject({ status: 503 });
});
it('fails closed if the limiter is unavailable', async () => {
  store.eval.mockImplementation(() => {
    throw new Error('offline');
  });
  await expect(
    new MetadataRateGuard(new ConfigService()).canActivate(context('stake1')),
  ).rejects.toMatchObject({ status: 503 });
});
