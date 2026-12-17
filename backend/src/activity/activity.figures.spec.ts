import { runtimeFixture } from '../runtime-config/runtime-config.fixture';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { GatewayActions } from '../governance/gateway-actions';
import type { GatewayActivity } from '../governance/gateway-activity';
import { ActivityService } from './activity.service';
import { activityQuerySchema, type ActivityFigures } from './activity.schemas';
import { ACTIVITY_CACHE_MS } from './activity.types';
import { MAINNET_CALENDAR } from '../common/epoch-calendar';

const activity = (
  read: (
    epoch: number,
    parameters: Record<string, string>,
  ) => Promise<unknown> = (epoch) =>
    Promise.resolve({ epoch, votes: 0, closed: false, updatedAt: null }),
) => {
  const epochVotes = vi.fn(
    async (epoch: number, parameters: Record<string, string>) => ({
      delegations: 0,
      ...((await read(epoch, parameters)) as object),
    }),
  );
  const votes = vi.fn();
  const gateway = { votes, epochVotes } as unknown as GatewayActivity;
  return Object.assign(gateway, { mocks: { votes, epochVotes } });
};
const empty = (epoch: number): ActivityFigures => ({
  epoch,
  sourceUpdatedAt: null,
  votes: { total: 0, yes: null, no: null, abstain: null },
  delegations: { count: 0, dreps: null, lovelace: null },
  notes: { count: 0, dreps: 0 },
});

describe('figures request races', () => {
  afterEach(() => vi.restoreAllMocks());
  it('does not replace the new epoch snapshot or pending read with an old in-flight read', async () => {
    const clock = vi
      .spyOn(Date, 'now')
      .mockReturnValue(MAINNET_CALENDAR[1] - 1);
    let finishOld!: (rows: { figures: ActivityFigures }[]) => void;
    const old = new Promise<{ figures: ActivityFigures }[]>((resolve) => {
      finishOld = resolve;
    });
    const query = vi
      .fn()
      .mockReturnValueOnce(old)
      .mockResolvedValue([{ figures: empty(1) }]);
    const service = new ActivityService(
      runtimeFixture(
        new ConfigService({
          CARDANO_NETWORK: 'mainnet',
          CARDANO_EPOCH_ANCHOR_MS: '0',
        }),
      ),
      {
        getMetadata: () => ({ tableName: 'drep_timeline_event' }),
        query,
      } as unknown as DataSource,
      new ConfigService({
        CARDANO_NETWORK: 'mainnet',
        CARDANO_EPOCH_ANCHOR_MS: '0',
      }),
      {} as BlockfrostService,
      activity(),
      {} as GatewayActions,
    );
    const first = service.getFigures();
    clock.mockReturnValue(MAINNET_CALENDAR[1]);
    expect(await service.getFigures()).toEqual(empty(1));
    finishOld([{ figures: empty(0) }]);
    expect(await first).toEqual(empty(0));
    expect(await service.getFigures()).toEqual(empty(1));
    expect(query).toHaveBeenCalledTimes(2);
  });
});

describe('figures votes from the Cardano gateway', () => {
  afterEach(() => vi.restoreAllMocks());
  const figures = (gateway: ReturnType<typeof activity>) => {
    vi.spyOn(Date, 'now').mockReturnValue(MAINNET_CALENDAR[1] + 10);
    const query = vi.fn().mockResolvedValue([{ figures: empty(1) }]);
    const service = new ActivityService(
      runtimeFixture(
        new ConfigService({
          CARDANO_NETWORK: 'mainnet',
          CARDANO_EPOCH_ANCHOR_MS: '0',
        }),
      ),
      {
        getMetadata: () => ({ tableName: 'drep_timeline_event' }),
        query,
      } as unknown as DataSource,
      new ConfigService({
        CARDANO_NETWORK: 'mainnet',
        CARDANO_EPOCH_ANCHOR_MS: '0',
      }),
      {} as BlockfrostService,
      gateway,
      {} as GatewayActions,
    );
    return { service, query };
  };

  it('takes the vote count from one activity/epochs read and never reads the vote log', async () => {
    const gateway = activity((epoch) =>
      Promise.resolve({
        epoch,
        votes: 42,
        delegations: 7,
        closed: false,
        updatedAt: '2026-12-10T06:00:00Z',
      }),
    );
    const f = figures(gateway);
    expect(await f.service.getFigures()).toMatchObject({
      epoch: 1,
      votes: { total: 42, yes: null, no: null, abstain: null },
      delegations: { count: 7, dreps: null, lovelace: null },
    });
    expect(gateway.mocks.epochVotes).toHaveBeenCalledWith(1, {
      category: 'vote',
    });
    expect(gateway.mocks.epochVotes).toHaveBeenCalledWith(1, {
      category: 'delegation',
    });
    expect(gateway.mocks.votes).not.toHaveBeenCalled();
    const [sql, parameters] = f.query.mock.calls[0] as [string, unknown[]];
    expect(sql).not.toMatch(
      /proposal_votes|drep_timeline_event|jsonb_to_recordset/,
    );
    expect(parameters[3]).toBe('2026-12-10T06:00:00Z');
    // A second request within the cache window reads nothing again.
    await f.service.getFigures();
    expect(gateway.mocks.epochVotes).toHaveBeenCalledTimes(2);
  });

  it('is unavailable, never zero, when the epoch count cannot be read', async () => {
    const f = figures(activity(() => Promise.reject(new Error('503'))));
    await expect(f.service.getFigures()).rejects.toThrow('503');
    expect(f.query).not.toHaveBeenCalled();
  });
});

describe('first-page cache expiry', () => {
  afterEach(() => vi.restoreAllMocks());
  const service = () =>
    new ActivityService(
      runtimeFixture(
        new ConfigService({
          CARDANO_NETWORK: 'mainnet',
          CARDANO_EPOCH_ANCHOR_MS: '0',
        }),
      ),
      {
        getMetadata: () => ({ tableName: 'drep_timeline_event' }),
      } as unknown as DataSource,
      new ConfigService({
        CARDANO_NETWORK: 'mainnet',
        CARDANO_EPOCH_ANCHOR_MS: '0',
      }),
      {} as BlockfrostService,
      activity(),
      {} as GatewayActions,
    ) as unknown as {
      figuresCache?: { expires: number };
      pageCacheMs(): number;
    };
  it('keeps the normal TTL when the figures snapshot is missing or stale', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const s = service();
    expect(s.pageCacheMs()).toBe(ACTIVITY_CACHE_MS);
    s.figuresCache = { expires: 999_000 };
    expect(s.pageCacheMs()).toBe(ACTIVITY_CACHE_MS);
  });
  it('expires with a live figures snapshot', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const s = service();
    s.figuresCache = { expires: 1_004_000 };
    expect(s.pageCacheMs()).toBe(4_000);
  });
});

describe('epoch vote counts', () => {
  afterEach(() => vi.restoreAllMocks());
  it('reads a page of epochs a few at a time, not all at once', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(MAINNET_CALENDAR[1] * 40);
    let open = 0;
    let most = 0;
    const gateway = activity(async (epoch) => {
      most = Math.max(most, ++open);
      await new Promise((resolve) => setTimeout(resolve, 1));
      open--;
      return { epoch, votes: 1, closed: true, updatedAt: null };
    });
    const epochs = Array.from({ length: 30 }, (_, i) => i);
    const service = new ActivityService(
      runtimeFixture(
        new ConfigService({
          CARDANO_NETWORK: 'mainnet',
          CARDANO_EPOCH_ANCHOR_MS: '0',
        }),
      ),
      {
        getMetadata: () => ({ tableName: 'drep_timeline_event' }),
        query: vi
          .fn()
          .mockResolvedValue(epochs.map((epoch) => ({ epoch, count: '2' }))),
      } as unknown as DataSource,
      new ConfigService({
        CARDANO_NETWORK: 'mainnet',
        CARDANO_EPOCH_ANCHOR_MS: '0',
      }),
      {} as BlockfrostService,
      gateway,
      {} as GatewayActions,
    );
    const summaries = await service['epochSummaries'](
      epochs,
      'scope',
      [],
      39,
      { category: 'vote' },
      null,
    );
    expect(summaries).toHaveLength(30);
    expect(summaries.every((summary) => summary.count === 3)).toBe(true);
    expect(gateway.mocks.epochVotes).toHaveBeenCalledTimes(30);
    expect(most).toBeLessThanOrEqual(6);
  });
});

describe('first-page cache and the CIP-179 feed switch', () => {
  afterEach(() => vi.restoreAllMocks());
  it('never serves a first page cached under the other feed setting', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const runtime = { isEnabled: vi.fn(() => false) };
    const service = new ActivityService(
      runtime,
      {
        getMetadata: () => ({ tableName: 'drep_timeline_event' }),
      } as unknown as DataSource,
      new ConfigService({
        CARDANO_NETWORK: 'mainnet',
        CARDANO_EPOCH_ANCHOR_MS: '0',
      }),
      {} as BlockfrostService,
      activity(),
      {} as GatewayActions,
    );
    const loadFirstPage = vi
      .spyOn(
        service as unknown as {
          loadFirstPage: (...args: unknown[]) => Promise<unknown>;
        },
        'loadFirstPage',
      )
      .mockImplementation(async (_query, _scope, cip179) => ({
        items: [],
        cip179,
      }));
    const query = activityQuerySchema.parse({});
    expect(await service.getActivity(query)).toMatchObject({ cip179: false });
    runtime.isEnabled.mockReturnValue(true);
    expect(await service.getActivity(query)).toMatchObject({ cip179: true });
    runtime.isEnabled.mockReturnValue(false);
    expect(await service.getActivity(query)).toMatchObject({ cip179: false });
    expect(loadFirstPage).toHaveBeenCalledTimes(2);
    expect(runtime.isEnabled).toHaveBeenCalledWith('activity-feed-cip179');
  });
});
