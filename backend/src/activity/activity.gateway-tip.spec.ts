import { runtimeFixture } from '../runtime-config/runtime-config.fixture';
import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { GatewayActions } from '../governance/gateway-actions';
import type { GatewayActivity } from '../governance/gateway-activity';
import {
  FAILED_TIP_MS,
  resetProfileMetricsCache,
} from '../governance/profile-metrics';
import { activityHeadSchema, activityQuerySchema } from './activity.schemas';
import { ActivityService } from './activity.service';
import { PREVIEW_CALENDAR } from '../common/epoch-calendar';

const now = Date.parse('2026-12-06T12:00:00.000Z');
const clockEpoch = 655;
const chainEpoch = 650;
const note = {
  time: '1796558400000000',
  kind: 'note',
  id: '41',
  timestamp: new Date(now).toISOString(),
  epoch: null,
  drep: null,
  title: 'An indexed public note',
};

function setup(items = [note]) {
  const builder = {
    select: vi.fn().mockReturnThis(),
    addSelect: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    getQuery: () => 'SELECT 1',
  };
  const query = vi.fn((sql: string, params?: unknown[]) => {
    if (sql.includes('sync_state')) return Promise.resolve([]);
    if (sql.startsWith('/* activity figures */')) {
      return Promise.resolve([
        {
          figures: {
            epoch: params?.[2],
            sourceUpdatedAt: null,
            votes: { total: 0, yes: 0, no: 0, abstain: 0 },
            delegations: { count: 0, dreps: 0, lovelace: '0' },
            notes: { count: 0, dreps: 0 },
          },
        },
      ]);
    }
    return Promise.resolve([
      {
        items,
        updated_groups: [],
        count: '1',
        relocated: false,
        has_older: false,
        has_newer: false,
        head: note,
      },
    ]);
  });
  const source = {
    getMetadata: () => ({ tableName: 'drep_timeline_event' }),
    getRepository: () => ({ createQueryBuilder: () => builder }),
    query,
  } as unknown as DataSource;
  const read = vi.fn().mockResolvedValue({
    epoch: chainEpoch,
    data: { network: 'preview', stake_snapshot_epoch: 651 },
  });
  const latest = vi.fn();
  const latestEpoch = vi.fn();
  const chain = {
    readGatewayGovernance: read,
    getLatestBlock: latest,
    getLatestEpoch: latestEpoch,
  } as unknown as BlockfrostService;
  const config = new ConfigService({
    CARDANO_EPOCH_ANCHOR_MS: String(now - clockEpoch * PREVIEW_CALENDAR[1]),
  });
  const epochVotes = vi.fn((epoch: number) =>
    Promise.resolve({
      epoch,
      votes: 0,
      delegations: 0,
      closed: false,
      updatedAt: null,
    }),
  );
  return {
    service: new ActivityService(
      runtimeFixture(config),
      source,
      config,
      chain,
      {
        votes: () => Promise.resolve({ votes: [], next: null }),
        delegations: () => Promise.resolve({ delegations: [], next: null }),
        epochVotes,
      } as unknown as GatewayActivity,
      {} as GatewayActions,
    ),
    query,
    read,
    epochVotes,
    latest,
    latestEpoch,
  };
}

const home = activityQuerySchema.parse({ minDelegationAda: '500' });
const pulse = activityQuerySchema.parse({ groupSmallDelegations: 'true' });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(now);
  vi.stubEnv('CARDANO_NETWORK', 'preview');
  resetProfileMetricsCache();
});
afterEach(() => {
  resetProfileMetricsCache();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe('Home and Pulse gateway freshness', () => {
  it.each([
    ['Home', home],
    ['Pulse', pulse],
  ])(
    'keeps the %s activity page when epoch totals are unavailable',
    async (_name, query) => {
      const vote = {
        ...note,
        id: 'vote-1',
        kind: 'vote',
        epoch: chainEpoch - 1,
      };
      const { service, epochVotes } = setup([vote]);
      epochVotes.mockRejectedValue(new ServiceUnavailableException());
      const page = await service.getActivity(query);
      expect(page).toMatchObject({ chainEpoch, count: 1, items: [vote] });
      expect(page.headCursor).toEqual(expect.any(String));
      expect(page.epochs).toBeUndefined();
      expect(epochVotes).toHaveBeenCalledWith(vote.epoch, { category: 'vote' });
    },
  );

  it('shares the native tip across Home, Pulse and head polls while figures use the configured clock', async () => {
    const { service, read, latest, latestEpoch, query } = setup();
    const [homePage, pulsePage] = await Promise.all([
      service.getActivity(home),
      service.getActivity(pulse),
    ]);
    expect(homePage.chainEpoch).toBe(chainEpoch);
    expect(pulsePage.chainEpoch).toBe(chainEpoch);
    const head = await service.getActivity(
      activityHeadSchema.parse({
        groupSmallDelegations: 'true',
        cursor: pulsePage.headCursor,
      }),
      true,
    );
    expect(head).toMatchObject({
      chainEpoch,
      figures: { epoch: clockEpoch },
      items: [note],
    });
    expect(read).toHaveBeenCalledExactlyOnceWith('tip');
    expect(latest).not.toHaveBeenCalled();
    expect(latestEpoch).not.toHaveBeenCalled();
    expect(query.mock.calls.some(([sql]) => sql.includes('sync_state'))).toBe(
      false,
    );
    const feedCalls = query.mock.calls.filter(
      ([sql]) => !sql.startsWith('/* activity figures */'),
    );
    expect(feedCalls.map(([, params]) => params?.[7])).toEqual([
      chainEpoch,
      chainEpoch,
      chainEpoch,
    ]);
    expect(await service.getFigures()).toMatchObject({ epoch: clockEpoch });
  });

  it.each(['wrong network', 'unavailable'])(
    'serves indexed activity with an unknown tip, held before a retry, never a legacy epoch, when the gateway is %s',
    async (failure) => {
      const { service, read, latest, latestEpoch, query } = setup();
      if (failure === 'unavailable')
        read.mockRejectedValueOnce(new Error('gateway unavailable'));
      else
        read.mockResolvedValueOnce({
          epoch: chainEpoch,
          data: { network: 'mainnet' },
        });
      expect(await service.getActivity(home)).toMatchObject({
        chainEpoch: null,
        items: [note],
      });
      expect(latest).not.toHaveBeenCalled();
      expect(latestEpoch).not.toHaveBeenCalled();
      expect(
        query.mock.calls
          .filter(([sql]) => !sql.startsWith('/* activity figures */'))
          .map(([, params]) => params?.[7]),
      ).toEqual([null]);
      await expect(service.getActivity(pulse)).resolves.toMatchObject({
        chainEpoch: null,
      });
      expect(read).toHaveBeenCalledTimes(1);
      vi.setSystemTime(Date.now() + FAILED_TIP_MS);
      await expect(service.getActivity(pulse)).resolves.toMatchObject({
        chainEpoch,
      });
      expect(read).toHaveBeenCalledTimes(2);
    },
  );

  it.each(['preview', 'mainnet'])(
    'checks the tip against the configured %s network',
    async (network) => {
      vi.stubEnv('CARDANO_NETWORK', network);
      const { service, read, latestEpoch } = setup();
      read.mockResolvedValue({ epoch: chainEpoch, data: { network } });
      await expect(service.getActivity(home)).resolves.toMatchObject({
        chainEpoch,
      });
      expect(read).toHaveBeenCalledExactlyOnceWith('tip');
      expect(latestEpoch).not.toHaveBeenCalled();
    },
  );
});
