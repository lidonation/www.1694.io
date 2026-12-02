import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { GovernanceService } from 'src/governance/governance.service';

const create = (getLatestBlock: () => Promise<unknown>) =>
  new GovernanceService({} as DataSource, new ConfigService(), {
    getLatestBlock,
  } as unknown as BlockfrostService);
afterEach(() => vi.useRealTimers());
describe('public governance chain epoch', () => {
  it('coalesces reads and refreshes the observed epoch after the public cache lifetime', async () => {
    vi.useFakeTimers();
    const latest = vi.fn().mockResolvedValue({ epoch: 100 });
    const service = create(latest);
    expect(
      await Promise.all([service.getChainEpoch(), service.getChainEpoch()]),
    ).toEqual([100, 100]);
    expect(latest).toHaveBeenCalledTimes(1);
    latest.mockResolvedValue({ epoch: 101 });
    expect(await service.getChainEpoch()).toBe(100);
    vi.advanceTimersByTime(60_001);
    expect(await service.getChainEpoch()).toBe(101);
  });
  it('does not use a calendar estimate when the provider fails, and throttles retries', async () => {
    vi.useFakeTimers();
    const latest = vi.fn().mockRejectedValue(new Error('offline'));
    const service = create(latest);
    expect(await service.getChainEpoch()).toBeNull();
    expect(await service.getChainEpoch()).toBeNull();
    expect(latest).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_001);
    latest.mockResolvedValue({ epoch: 0 });
    expect(await service.getChainEpoch()).toBe(0);
  });
  it.each([-1, 1.5, '100', null])(
    'rejects invalid provider epoch %s',
    async (epoch) => {
      expect(
        await create(() => Promise.resolve({ epoch })).getChainEpoch(),
      ).toBeNull();
    },
  );
});
