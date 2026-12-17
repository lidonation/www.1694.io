import { runtimeFixture } from '../runtime-config/runtime-config.fixture';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { GovernanceService } from 'src/governance/governance.service';
import { FAILED_TIP_MS } from 'src/governance/profile-metrics';
import { useGatewayNetwork } from '../../test/helpers/gateway-tip';

const tip = (epoch: unknown) => ({ epoch, data: { network: 'preview' } });
const create = (readGatewayGovernance: () => Promise<unknown>) =>
  new GovernanceService(
    runtimeFixture(new ConfigService()),
    {} as DataSource,
    new ConfigService(),
    {
      readGatewayGovernance,
    } as unknown as BlockfrostService,
  );
beforeEach(() => useGatewayNetwork());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});
describe('public governance chain epoch', () => {
  it('reads the gateway tip, coalesces reads and refreshes after the shared cache lifetime', async () => {
    vi.useFakeTimers();
    const read = vi.fn().mockResolvedValue(tip(100));
    const service = create(read);
    expect(
      await Promise.all([service.getChainEpoch(), service.getChainEpoch()]),
    ).toEqual([100, 100]);
    expect(read).toHaveBeenCalledExactlyOnceWith('tip');
    read.mockResolvedValue(tip(101));
    expect(await service.getChainEpoch()).toBe(100);
    vi.advanceTimersByTime(60_001);
    expect(await service.getChainEpoch()).toBe(101);
  });
  it('does not use a calendar estimate when the tip fails, and holds the failure', async () => {
    vi.useFakeTimers();
    const read = vi.fn().mockRejectedValue(new Error('offline'));
    const service = create(read);
    expect(await service.getChainEpoch()).toBeNull();
    expect(await service.getChainEpoch()).toBeNull();
    expect(read).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(FAILED_TIP_MS + 1);
    read.mockResolvedValue(tip(0));
    expect(await service.getChainEpoch()).toBe(0);
  });
  it.each([-1, 1.5, '100', null])(
    'rejects invalid tip epoch %s',
    async (epoch) => {
      expect(
        await create(() => Promise.resolve(tip(epoch))).getChainEpoch(),
      ).toBeNull();
    },
  );
  it('rejects a tip from another network', async () => {
    const read = () =>
      Promise.resolve({ epoch: 100, data: { network: 'mainnet' } });
    expect(await create(read).getChainEpoch()).toBeNull();
  });
});
