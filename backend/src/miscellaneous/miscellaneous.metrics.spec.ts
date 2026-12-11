import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServiceUnavailableException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import type { IpfsService } from 'src/ipfs/ipfs.service';
import type { HttpService } from '@nestjs/axios';
import type { KoiosService } from 'src/koios/koios.service';
import type {
  GatewayAction,
  GatewayActions,
} from 'src/governance/gateway-actions';
import { resetProfileMetricsCache } from 'src/governance/profile-metrics';
import { MiscellaneousService } from './miscellaneous.service';

const figures = vi.hoisted(() => vi.fn());
vi.mock('src/governance/pinned-drep-directory', () => ({
  getStandaloneDRepFigures: figures,
}));

const tip = (epoch: number) => ({
  source: 'dbsync',
  epoch,
  block_height: 1,
  slot: 1,
  updated_at: '2026-12-11T10:00:00Z',
  data: { network: 'preview' },
  next_cursor: null,
});
const pinned = {
  totalRegisteredDReps: 2,
  totalActiveDReps: 1,
  totalRegisteredStakeAddresses: 12,
  totalVotingPower: 11,
  votingPower: {
    delegatedToDReps: 8,
    alwaysAbstain: 1,
    alwaysNoConfidence: 2,
    total: 11,
  },
  votingPowerConcentration: { top10: 50, top25: 70, top50: 90, top100: 100 },
  drepTurnout: { percentage: 40 },
  epoch: 1199,
  chainEpoch: 1200,
  updatedAt: '2026-12-11T09:00:00.000Z',
};
const treasuryAction = (n: number, enacted: number | null) =>
  ({
    id: `gov_action${n}`,
    tx_hash: n.toString(16).padStart(64, '0'),
    cert_index: 0,
    governance_type: 'treasury_withdrawals',
    enacted_epoch: enacted,
  }) as unknown as GatewayAction;

function setup() {
  figures.mockResolvedValue(pinned);
  const chain = {
    readGatewayGovernance: vi.fn().mockResolvedValue(tip(1200)),
  };
  const koios = {
    getTreasuryBalance: vi
      .fn()
      .mockResolvedValue({ balance: 150, epoch: 1200 }),
  };
  const gateway = {
    browseProposals: vi.fn().mockResolvedValue({ total: 51, rows: [] }),
    openActions: vi.fn().mockResolvedValue([{}, {}, {}]),
    listActions: vi.fn().mockResolvedValue({
      actions: [
        treasuryAction(1, 1190),
        treasuryAction(2, null),
        treasuryAction(3, 1201),
      ],
    }),
    withdrawals: vi.fn((action: GatewayAction) =>
      Promise.resolve(
        action.tx_hash.endsWith('1')
          ? [{ amountLovelace: '12000000' }, { amountLovelace: '500000' }]
          : [{ amountLovelace: '99000000' }],
      ),
    ),
  };
  const query = vi.fn();
  const service = new MiscellaneousService(
    { query } as unknown as DataSource,
    chain as unknown as BlockfrostService,
    {} as IpfsService,
    {} as HttpService,
    koios as unknown as KoiosService,
    gateway as unknown as GatewayActions,
  );
  return { service, chain, koios, gateway, query };
}

beforeEach(() => {
  vi.stubEnv('CARDANO_NETWORK', 'preview');
  resetProfileMetricsCache();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetProfileMetricsCache();
});

describe('MiscellaneousService.getMetrics', () => {
  it('reads every on-chain figure from the gateway and Koios, never the app database', async () => {
    const { service, query, gateway } = setup();
    const metrics = await service.getMetrics();
    expect(metrics).toEqual({
      ...pinned,
      totalLiveStake: null,
      totalProposals: 51,
      liveProposals: 3,
      treasury: { balance: 150, epoch: 1200, withdrawn: 12.5 },
    });
    expect(query).not.toHaveBeenCalled();
    expect(gateway.listActions).toHaveBeenCalledWith({
      type: 'treasury_withdrawals',
    });
  });

  it('keeps the other figures when the treasury cannot be read', async () => {
    const { service, koios, gateway } = setup();
    koios.getTreasuryBalance.mockRejectedValue(new Error('koios down'));
    gateway.withdrawals.mockRejectedValue(new Error('gateway down'));
    const metrics = await service.getMetrics();
    expect(metrics.treasury).toEqual({
      balance: null,
      epoch: null,
      withdrawn: null,
    });
    expect(metrics.totalProposals).toBe(51);
  });

  it('answers 503 when the gateway DRep figures are unavailable', async () => {
    const { service } = setup();
    figures.mockRejectedValue(
      new ServiceUnavailableException('DRep figures are unavailable.'),
    );
    await expect(service.getMetrics()).rejects.toMatchObject({ status: 503 });
  });

  it('serves Home and Directory from the same gateway figures', async () => {
    const { service } = setup();
    expect(await service.getHomeMetrics()).toMatchObject({
      totalActiveDReps: 1,
      liveProposals: 3,
      totalLiveStake: null,
    });
    expect(await service.getDirectoryMetrics()).toEqual({
      ...pinned,
      totalLiveStake: null,
    });
  });
});
