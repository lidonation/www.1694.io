import { describe, it, expect, vi } from 'vitest';
import { Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { IpfsService } from 'src/ipfs/ipfs.service';
import { HttpService } from '@nestjs/axios';
import { KoiosService } from 'src/koios/koios.service';
import { MiscellaneousService } from './miscellaneous.service';
import {
  DREP_FRESHNESS_SQL,
  getDRepFreshness,
} from 'src/governance/drep-freshness';
import { TOTAL_LIVE_STAKE_SQL } from 'src/governance/drep-stake.util';

describe('MiscellaneousService.getMetrics', () => {
  it('reports total live stake from delegators, separately from voting power', async () => {
    const query = vi.fn(async (sql: string) => {
      if (sql === TOTAL_LIVE_STAKE_SQL)
        return [{ total_lovelace: '45000000000123456' }];
      if (sql.includes('voting_power_ada')) return [{ total: '44000000000.5' }];
      if (sql.includes('drep_delegators')) return [{ count: '1000' }];
      if (sql.includes('active = true')) return [{ count: '900' }];
      if (sql.includes('FROM proposals'))
        return [{ count: '7', total_count: '197' }];
      return [{ count: '1200' }];
    });
    const service = new MiscellaneousService(
      { query } as unknown as DataSource,
      {} as BlockfrostService,
      {} as IpfsService,
      {} as HttpService,
      { isConfigured: () => false } as unknown as KoiosService,
    );

    const metrics = await service.getMetrics();

    expect(metrics.totalVotingPower).toBe(44000000000.5);
    expect(metrics.totalLiveStake).toBeCloseTo(45000000000.123, 2);
    expect(metrics.totalLiveStake).not.toBe(metrics.totalVotingPower);
    expect(metrics.totalRegisteredStakeAddresses).toBe(1000);
    expect(metrics.totalProposals).toBe(197);
  });
});

describe('Governance Outlook response', () => {
  const setup = () => {
    const query = vi.fn(async (sql: string) => {
      if (sql.includes('sync_state'))
        return [{ epoch: 590, updated_at: '2026-11-27T10:00:00Z' }];
      if (sql.includes('LEFT JOIN drep_epoch_stake'))
        return [
          {
            drep_id: 'drep1',
            hex: '',
            amount_lovelace: '1000001',
            snapshot_epoch_no: 590,
            snapshotted_at: new Date('2026-10-01T00:00:00Z'),
          },
          {
            drep_id: 'drep_always_abstain',
            hex: '',
            amount_lovelace: '2000000',
            snapshot_epoch_no: 594,
            snapshotted_at: new Date('2026-11-01T00:00:00Z'),
          },
        ];
      if (sql.includes('SELECT governance_description'))
        return [
          {
            governance_description: {
              tag: 'TreasuryWithdrawals',
              contents: [[['recipient', '5000000']], null],
            },
          },
        ];
      if (sql.includes('ratified_epoch IS NULL'))
        return [{ count: '2', total_count: '10' }];
      if (sql.includes('voting_power_ada')) return [{ total: '99' }];
      if (sql === TOTAL_LIVE_STAKE_SQL) return [{ total_lovelace: '1234567' }];
      return [{ count: '10' }];
    });
    const chain = {
      getLatestEpoch: vi.fn().mockResolvedValue({ epoch: 594 }),
    };
    const koios = {
      isConfigured: vi.fn().mockReturnValue(true),
      getTreasuryBalance: vi
        .fn()
        .mockResolvedValue({ balance: 100.5, epoch: 594 }),
    };
    const db = { query } as unknown as DataSource;
    const service = new MiscellaneousService(
      db,
      chain as unknown as BlockfrostService,
      {} as IpfsService,
      {} as HttpService,
      koios as unknown as KoiosService,
    );
    return { service, query, chain, koios, db };
  };

  it('returns the additive panel and preserves the legacy voting-power field', async () => {
    const { service } = setup();
    const metrics = await service.getMetrics();
    expect(metrics).toMatchObject({
      totalVotingPower: 99,
      totalProposals: 10,
      liveProposals: 2,
      votingPower: {
        delegatedToDReps: 1.000001,
        alwaysAbstain: 2,
        alwaysNoConfidence: 0,
        total: 3.000001,
      },
      treasury: { withdrawn: 5, balance: 100.5, epoch: 594 },
      epoch: 590,
      updatedAt: '2026-11-27T10:00:00.000Z',
      chainEpoch: 594,
    });
  });

  it('uses exactly the directory helper even when metrics and provenance caches expire at different times', async () => {
    vi.useFakeTimers();
    try {
      const { db, service, query } = setup();
      await getDRepFreshness(db);
      vi.advanceTimersByTime(30_000);
      await service.getMetrics();
      const original = query.getMockImplementation();
      query.mockImplementation((sql: string) =>
        sql.includes('sync_state')
          ? Promise.resolve([
              { epoch: 594, updated_at: '2026-11-28T10:00:00Z' },
            ])
          : original(sql),
      );
      vi.advanceTimersByTime(30_001);
      const directory = await getDRepFreshness(db);
      expect(await service.getMetrics()).toMatchObject(directory);
      expect(directory.updatedAt).toBe('2026-11-28T10:00:00.000Z');
    } finally {
      vi.useRealTimers();
    }
  });

  it('returns the other figures with null treasury on an upstream failure', async () => {
    const { service, koios } = setup();
    koios.getTreasuryBalance.mockRejectedValue(new Error('unavailable'));
    expect(await service.getMetrics()).toMatchObject({
      totalProposals: 10,
      liveProposals: 2,
      treasury: { withdrawn: null, balance: null, epoch: null },
    });
  });

  it('isolates a failed local treasury query without hiding the other figures', async () => {
    const { service, query } = setup();
    const original = query.getMockImplementation();
    query.mockImplementation((sql: string) => {
      if (sql.includes('SELECT governance_description'))
        return Promise.reject(new Error('treasury query failed'));
      return original(sql);
    });
    expect(await service.getMetrics()).toMatchObject({
      totalProposals: 10,
      treasury: { withdrawn: null, balance: null, epoch: null },
    });
  });

  it('isolates a failed turnout query without hiding the other figures', async () => {
    const { service, query } = setup();
    const original = query.getMockImplementation();
    query.mockImplementation((sql: string) => {
      if (sql.includes('FROM proposal_votes'))
        return Promise.reject(new Error('turnout query failed'));
      return original(sql);
    });
    const metrics = await service.getMetrics();
    expect(metrics).toMatchObject({
      totalProposals: 10,
      liveProposals: 2,
      treasury: { balance: 100.5 },
      drepTurnout: {
        percentage: null,
        actionCount: 0,
        windowEpochs: 6,
        denominator: 'unavailable',
        voteCount: 0,
      },
    });
    expect(metrics.votingPowerConcentration.top10).toBe(100);
  });

  it.each([null, {}, { epoch: -1 }, { epoch: '594' }, { epoch: NaN }])(
    'does not coerce malformed chain freshness %#',
    async (data) => {
      const { service, chain, koios } = setup();
      chain.getLatestEpoch.mockResolvedValue(data);
      expect(await service.getMetrics()).toMatchObject({
        chainEpoch: null,
        liveProposals: null,
      });
      expect(koios.getTreasuryBalance).not.toHaveBeenCalled();
    },
  );

  it('does not guess chain epoch or live/treasury figures when chain lookup fails', async () => {
    const { service, chain } = setup();
    chain.getLatestEpoch.mockRejectedValue(new Error('offline'));
    expect(await service.getMetrics()).toMatchObject({
      totalProposals: 10,
      chainEpoch: null,
      liveProposals: null,
      epoch: 590,
      treasury: { withdrawn: null, balance: null, epoch: null },
    });
  });

  it('coalesces requests, expires cache, and never refreshes stored provenance with request time', async () => {
    vi.useFakeTimers();
    try {
      const { service, query, koios } = setup();
      const [a, b] = await Promise.all([
        service.getMetrics(),
        service.getMetrics(),
      ]);
      expect(a).toEqual(b);
      expect(koios.getTreasuryBalance).toHaveBeenCalledTimes(1);
      const queries = query.mock.calls.length;
      await service.getMetrics();
      expect(query).toHaveBeenCalledTimes(queries);
      vi.advanceTimersByTime(299999);
      await service.getMetrics();
      expect(query).toHaveBeenCalledTimes(queries + 1);
      expect(query).toHaveBeenLastCalledWith(DREP_FRESHNESS_SQL);
      expect(koios.getTreasuryBalance).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(2);
      const refreshed = await service.getMetrics();
      expect(refreshed.updatedAt).toBe(a.updatedAt);
      expect(koios.getTreasuryBalance).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('leaves treasury off without calling Koios when it is not configured', async () => {
    const { service, koios } = setup();
    koios.isConfigured.mockReturnValue(false);
    expect(await service.getMetrics()).toMatchObject({
      liveProposals: 2,
      treasury: { withdrawn: null, balance: null, epoch: null },
    });
    expect(koios.getTreasuryBalance).not.toHaveBeenCalled();
  });

  it('logs isolated source failures and the cause of a failed load', async () => {
    const { service, koios } = setup();
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    const error = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
    try {
      koios.getTreasuryBalance.mockRejectedValue(new Error('koios down'));
      await service.getMetrics();
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('koios down'));
      const fresh = setup();
      const cause = new Error('database unavailable');
      fresh.query.mockRejectedValueOnce(cause);
      await expect(fresh.service.getMetrics()).rejects.toThrow();
      expect(error).toHaveBeenCalledWith(
        'Failed to load governance metrics',
        cause,
      );
    } finally {
      warn.mockRestore();
      error.mockRestore();
    }
  });

  it('does not cache a rejected local load', async () => {
    const { service, query } = setup();
    query.mockRejectedValueOnce(new Error('database unavailable'));
    await expect(service.getMetrics()).rejects.toThrow();
    expect(await service.getMetrics()).toMatchObject({ totalProposals: 10 });
  });
});
