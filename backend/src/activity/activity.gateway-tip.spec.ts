import { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { resetProfileMetricsCache } from '../governance/profile-metrics';
import { VOTE_FRESHNESS_SQL } from '../governance/vote-freshness';
import { activityHeadSchema, activityQuerySchema } from './activity.schemas';
import { ActivityService } from './activity.service';
import { ACTIVITY_EPOCH_DURATION_MS } from './activity.types';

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

function setup() {
  const builder = {
    select: vi.fn().mockReturnThis(),
    addSelect: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    getQuery: () => 'SELECT 1',
  };
  const query = vi.fn((sql: string, params?: unknown[]) => {
    if (sql === VOTE_FRESHNESS_SQL) return Promise.resolve([]);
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
        items: [note],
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
  const latest = vi.fn().mockResolvedValue({ epoch: 629 });
  const latestEpoch = vi.fn();
  const chain = {
    readGatewayGovernance: read,
    getLatestBlock: latest,
    getLatestEpoch: latestEpoch,
  } as unknown as BlockfrostService;
  const config = new ConfigService({
    CARDANO_EPOCH_ANCHOR_MS: String(
      now - clockEpoch * ACTIVITY_EPOCH_DURATION_MS,
    ),
  });
  return {
    service: new ActivityService(source, config, chain),
    query,
    read,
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
  vi.stubEnv('GOVERNANCE_TIP_GATEWAY', 'true');
  resetProfileMetricsCache();
});
afterEach(() => {
  resetProfileMetricsCache();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe('Home and Pulse gateway freshness', () => {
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
    expect(query.mock.calls.some(([sql]) => sql === VOTE_FRESHNESS_SQL)).toBe(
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
    'keeps serving indexed activity with an unknown tip when the gateway is %s',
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
      vi.setSystemTime(now + 59_999);
      expect(await service.getActivity(pulse)).toMatchObject({
        chainEpoch: null,
        items: [note],
      });
      expect(read).toHaveBeenCalledTimes(1);
      expect(latest).not.toHaveBeenCalled();
      expect(latestEpoch).not.toHaveBeenCalled();
      expect(
        query.mock.calls
          .filter(([sql]) => !sql.startsWith('/* activity figures */'))
          .map(([, params]) => params?.[7]),
      ).toEqual([null, null]);
      vi.setSystemTime(now + 60_001);
      await expect(service.getActivity(home)).resolves.toMatchObject({
        chainEpoch,
      });
      expect(read).toHaveBeenCalledTimes(2);
    },
  );

  it.each([
    ['preview', 'false'],
    ['mainnet', 'true'],
  ])(
    'keeps the compatibility tip on %s with the switch %s',
    async (network, enabled) => {
      vi.stubEnv('CARDANO_NETWORK', network);
      vi.stubEnv('GOVERNANCE_TIP_GATEWAY', enabled);
      const { service, read, latest } = setup();
      await expect(service.getActivity(home)).resolves.toMatchObject({
        chainEpoch: 629,
      });
      expect(latest).toHaveBeenCalledOnce();
      expect(read).not.toHaveBeenCalled();
    },
  );
});
