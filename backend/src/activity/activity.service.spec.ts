import { runtimeFixture } from '../runtime-config/runtime-config.fixture';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import { ActivityService } from './activity.service';
import {
  activityHeadSchema,
  activityQuerySchema,
  activityScope,
} from './activity.schemas';
import { encodeActivityCursor } from './activity.cursor';
import { ServiceUnavailableException } from '@nestjs/common';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { GatewayActions } from '../governance/gateway-actions';
import type { GatewayActivity } from '../governance/gateway-activity';
import type { HandleWarmup } from '../handles/handle-warmup';
import { resetProfileMetricsCache } from '../governance/profile-metrics';
import type { BudgetBallotActivityReader } from '../actions-proposals/budget-ballot-activity';

describe('activity chain epoch', () => {
  beforeEach(() => {
    vi.stubEnv('CARDANO_NETWORK', 'preview');
    resetProfileMetricsCache();
  });
  afterEach(() => {
    resetProfileMetricsCache();
    vi.unstubAllEnvs();
  });

  it.each([
    650,
    0,
    null,
    '650',
    -1,
    1.5,
    Number.MAX_SAFE_INTEGER + 1,
    'offline',
  ])(
    'returns the validated chain tip, never an event-time or vote-sync estimate: %s',
    async (epoch) => {
      const builder = {
        select: vi.fn().mockReturnThis(),
        addSelect: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        andWhere: vi.fn().mockReturnThis(),
        getQuery: () => 'SELECT 1',
      };
      const query = vi.fn((sql: string, parameters?: unknown[]) => {
        if (sql.includes('sync_state'))
          return Promise.resolve([{ updated_at: '2026-11-25', epoch: '999' }]);
        if (sql.startsWith('/* activity figures */'))
          return Promise.resolve([
            {
              figures: {
                epoch: parameters?.[2],
                sourceUpdatedAt: null,
                votes: { total: 0, yes: 0, no: 0, abstain: 0 },
                delegations: { count: 0, dreps: 0, lovelace: '0' },
                notes: { count: 0, dreps: 0 },
              },
            },
          ]);
        return Promise.resolve([
          {
            items: [],
            updated_groups: [],
            count: '0',
            relocated: false,
            has_older: false,
            has_newer: false,
            head: null,
          },
        ]);
      });
      const source = {
        getMetadata: () => ({ tableName: 'drep_timeline_event' }),
        getRepository: () => ({ createQueryBuilder: () => builder }),
        query,
      } as unknown as DataSource;
      const chain = {
        readGatewayGovernance:
          epoch === 'offline'
            ? vi.fn().mockRejectedValue(new Error('offline'))
            : vi.fn().mockResolvedValue({
                source: 'dbsync',
                epoch,
                block_height: 2000,
                slot: 100,
                updated_at: '2026-11-25T00:00:00Z',
                data: { network: 'preview' },
                next_cursor: null,
              }),
      } as unknown as BlockfrostService;
      const service = new ActivityService(
        runtimeFixture(new ConfigService()),
        source,
        new ConfigService(),
        chain,
        {
          votes: () => Promise.resolve({ votes: [], next: null }),
          delegations: () => Promise.resolve({ delegations: [], next: null }),
          epochVotes: (epoch: number) =>
            Promise.resolve({
              epoch,
              votes: 0,
              closed: false,
              updatedAt: null,
            }),
        } as unknown as GatewayActivity,
        {} as GatewayActions,
      );
      const page = await service.getActivity(activityQuerySchema.parse({}));
      const expected = epoch === 650 || epoch === 0 ? epoch : null;
      expect(page.chainEpoch).toBe(expected);
      // The same validated epoch, or null, drives the shared action status SQL.
      const feedCall = query.mock.calls.find(
        ([sql]) =>
          !sql.includes('sync_state') &&
          !sql.startsWith('/* activity figures */'),
      );
      expect(feedCall?.[1]?.[7]).toBe(expected);
      expect(page.items).toEqual([]);
    },
  );
});

describe('activity head polls', () => {
  it('keep delivering new items when the figures cards cannot be read', async () => {
    const service = new ActivityService(
      runtimeFixture(new ConfigService({ CARDANO_NETWORK: 'preview' })),
      {} as DataSource,
      new ConfigService({ CARDANO_NETWORK: 'preview' }),
      {} as BlockfrostService,
      {} as GatewayActivity,
      {} as GatewayActions,
    );
    const page = { items: [{ id: 'vote-1' }], nextCursor: null };
    const internals = service as unknown as {
      load: () => Promise<typeof page>;
      getFigures: () => Promise<unknown>;
    };
    internals.load = vi.fn().mockResolvedValue(page);
    internals.getFigures = vi.fn().mockRejectedValue(new Error('gateway 503'));
    const head = await service.getActivity(activityQuerySchema.parse({}), true);
    expect(head.items).toEqual([{ id: 'vote-1' }]);
    expect(head.figures).toBeUndefined();
  });
});

describe('activity handle warm-up', () => {
  it('warms the handles of every stake address and DRep on a served page', async () => {
    const warm = vi.fn();
    const service = new ActivityService(
      runtimeFixture(new ConfigService({ CARDANO_NETWORK: 'preview' })),
      {} as DataSource,
      new ConfigService({ CARDANO_NETWORK: 'preview' }),
      {} as BlockfrostService,
      {} as GatewayActivity,
      {} as GatewayActions,
      undefined,
      undefined,
      undefined,
      { warm } as unknown as HandleWarmup,
    );
    const page = {
      items: [
        { id: 'vote-1', drep: { id: 'drep1one', name: null } },
        {
          id: 'del-1',
          drep: { id: 'drep1two', name: null },
          stakeAddress: 'stake1a',
        },
        { id: 'note-1', drep: null },
      ],
      nextCursor: null,
    };
    const internals = service as unknown as {
      load: () => Promise<typeof page>;
      getFigures: () => Promise<unknown>;
    };
    internals.load = vi.fn().mockResolvedValue(page);
    internals.getFigures = vi.fn().mockResolvedValue(undefined);
    await service.getActivity(activityQuerySchema.parse({}));
    await service.getActivity(activityQuerySchema.parse({}), true);
    expect(warm).toHaveBeenCalledTimes(2);
    expect(warm).toHaveBeenCalledWith(['drep1one', 'drep1two', 'stake1a']);
  });
});

describe('activity delegations from the gateway', () => {
  it('reads delegations from activity/events and passes them to the feed, reading no chain table', async () => {
    const query = vi.fn((sql: string) =>
      Promise.resolve(
        sql.startsWith('/* activity figures */')
          ? [{ figures: { epoch: 1, notes: { count: 0, dreps: 0 } } }]
          : [
              {
                items: [],
                updated_groups: [],
                count: '0',
                relocated: false,
                has_older: false,
                has_newer: false,
                head: null,
              },
            ],
      ),
    );
    const delegation = {
      id: `${'ab'.repeat(32)}:0`,
      time: 1_765_000_000_000_000,
      drep_id: 'drep1abc',
      stake_address: 'stake_test1uabc',
      timestamp: '2025-12-06T05:46:40.000Z',
      epoch: 1100,
      amount_lovelace: null,
    };
    const delegations = vi.fn(() =>
      Promise.resolve({ delegations: [delegation], next: null }),
    );
    const service = new ActivityService(
      runtimeFixture(new ConfigService({ CARDANO_NETWORK: 'preview' })),
      { query } as unknown as DataSource,
      new ConfigService({ CARDANO_NETWORK: 'preview' }),
      {
        readGatewayGovernance: vi.fn().mockRejectedValue(new Error('offline')),
      } as unknown as BlockfrostService,
      {
        votes: () => Promise.resolve({ votes: [], next: null }),
        delegations,
        epochVotes: (epoch: number) =>
          Promise.resolve({
            epoch,
            votes: 0,
            delegations: 0,
            closed: false,
            updatedAt: null,
          }),
      } as unknown as GatewayActivity,
      {} as GatewayActions,
    );
    await service.getActivity(
      activityQuerySchema.parse({ groupSmallDelegations: 'true' }),
    );
    expect(delegations).toHaveBeenCalledWith(
      { category: 'delegation' },
      expect.objectContaining({ order: 'desc' }),
    );
    const feed = query.mock.calls.find(
      ([sql]) => !sql.startsWith('/* activity figures */'),
    ) as unknown as [string, unknown[]];
    expect(feed[0]).not.toMatch(/drep_timeline_event|\bdreps\b/);
    expect(JSON.parse(feed[1][13] as string)).toEqual([
      {
        id: delegation.id,
        drep_id: 'drep1abc',
        stake_address: 'stake_test1uabc',
        timestamp: delegation.timestamp,
        epoch: 1100,
        amount_lovelace: null,
      },
    ]);
  });

  it('reads no delegations under an action filter', async () => {
    const delegations = vi.fn();
    const service = new ActivityService(
      runtimeFixture(new ConfigService({ CARDANO_NETWORK: 'preview' })),
      {
        query: () =>
          Promise.resolve([
            {
              items: [],
              updated_groups: [],
              count: '0',
              relocated: false,
              has_older: false,
              has_newer: false,
              head: null,
            },
          ]),
      } as unknown as DataSource,
      new ConfigService({ CARDANO_NETWORK: 'preview' }),
      {
        readGatewayGovernance: vi.fn().mockRejectedValue(new Error('offline')),
      } as unknown as BlockfrostService,
      {
        votes: () => Promise.resolve({ votes: [], next: null }),
        delegations,
        epochVotes: vi.fn(),
      } as unknown as GatewayActivity,
      {} as GatewayActions,
    );
    await service.getActivity(
      activityQuerySchema.parse({ action: `${'cd'.repeat(32)}#0` }),
    );
    expect(delegations).not.toHaveBeenCalled();
  });
});

describe('activity Ekklesia ballots', () => {
  it('shares one ballot read between feeds that miss the cache together', async () => {
    let finish: (rows: unknown[]) => void = () => {};
    const read = vi.fn(
      () =>
        new Promise<unknown[]>((resolve) => {
          finish = resolve;
        }),
    );
    const service = new ActivityService(
      runtimeFixture(new ConfigService({ CARDANO_NETWORK: 'preview' })),
      {} as DataSource,
      new ConfigService({ CARDANO_NETWORK: 'preview' }),
      {} as BlockfrostService,
      {} as GatewayActivity,
      {} as GatewayActions,
      undefined,
      undefined,
      { read } as unknown as BudgetBallotActivityReader,
    );
    const internals = service as unknown as {
      ballots: (
        reader: BudgetBallotActivityReader,
        drep: string | undefined,
      ) => Promise<unknown[]>;
    };
    const reader = { read } as unknown as BudgetBallotActivityReader;
    const first = internals.ballots(reader, undefined);
    const second = internals.ballots(reader, undefined);
    finish([]);
    await expect(Promise.all([first, second])).resolves.toEqual([[], []]);
    expect(read).toHaveBeenCalledTimes(1);
    await internals.ballots(reader, undefined);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('lets the next feed retry after a failed ballot read', async () => {
    const read = vi
      .fn()
      .mockRejectedValueOnce(new Error('statement timeout'))
      .mockResolvedValueOnce([]);
    const service = new ActivityService(
      runtimeFixture(new ConfigService({ CARDANO_NETWORK: 'preview' })),
      {} as DataSource,
      new ConfigService({ CARDANO_NETWORK: 'preview' }),
      {} as BlockfrostService,
      {} as GatewayActivity,
      {} as GatewayActions,
    );
    const internals = service as unknown as {
      ballots: (
        reader: BudgetBallotActivityReader,
        drep: string | undefined,
      ) => Promise<unknown[]>;
    };
    const reader = { read } as unknown as BudgetBallotActivityReader;
    await expect(internals.ballots(reader, 'drep1x')).rejects.toThrow(
      'statement timeout',
    );
    await expect(internals.ballots(reader, 'drep1x')).resolves.toEqual([]);
    expect(read).toHaveBeenCalledTimes(2);
  });
});

describe('activity when the gateway cannot read delegations', () => {
  const drep = 'drep1yt8p080ajks6zdnxd9z6a6q60p9sm9j5rl7tc63mfna8r6cnp4wr3';
  const setup = () => {
    const query = vi.fn((sql: string, _parameters?: unknown[]) =>
      Promise.resolve(
        sql.startsWith('/* activity figures */')
          ? [{ figures: { epoch: 1, notes: { count: 0, dreps: 0 } } }]
          : [
              {
                items: [],
                updated_groups: [],
                count: '0',
                relocated: false,
                has_older: false,
                has_newer: false,
                head: null,
              },
            ],
      ),
    );
    const delegations = vi.fn(() =>
      Promise.reject(
        new ServiceUnavailableException('Governance activity is unavailable.'),
      ),
    );
    const service = new ActivityService(
      runtimeFixture(new ConfigService({ CARDANO_NETWORK: 'preview' })),
      { query } as unknown as DataSource,
      new ConfigService({ CARDANO_NETWORK: 'preview' }),
      {
        readGatewayGovernance: vi.fn().mockRejectedValue(new Error('offline')),
      } as unknown as BlockfrostService,
      {
        votes: () => Promise.resolve({ votes: [], next: null }),
        delegations,
        epochVotes: (epoch: number) =>
          Promise.resolve({
            epoch,
            votes: 0,
            delegations: 0,
            closed: false,
            updatedAt: null,
          }),
      } as unknown as GatewayActivity,
      {} as GatewayActions,
    );
    return { service, query, delegations };
  };

  it('serves a page from the other sources and names delegations as unavailable', async () => {
    const { service, query } = setup();
    const page = await service.getActivity(activityQuerySchema.parse({ drep }));
    expect(page.unavailable).toEqual(['delegations']);
    const feed = query.mock.calls.find(
      ([sql]) => !sql.startsWith('/* activity figures */'),
    );
    expect(feed?.[1]?.[13]).toBe('[]');
  });

  it('does not cache a page that is missing delegations', async () => {
    const { service, delegations } = setup();
    await service.getActivity(activityQuerySchema.parse({ drep }));
    await service.getActivity(activityQuerySchema.parse({ drep }));
    expect(delegations.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('keeps failing head polls so the live watermark never skips unread delegations', async () => {
    const { service } = setup();
    const internals = service as unknown as {
      getFigures: () => Promise<unknown>;
    };
    internals.getFigures = vi.fn().mockResolvedValue(undefined);
    await expect(
      service.getActivity(
        activityHeadSchema.parse({
          drep,
          cursor: encodeActivityCursor(
            { time: '1', kind: 'vote', id: 'x' },
            `head:${activityScope(activityQuerySchema.parse({ drep }))}`,
          ),
        }),
        true,
      ),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
