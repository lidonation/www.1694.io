import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { GatewayActions } from '../governance/gateway-actions';
import type { GatewayVote, GatewayVotes } from '../governance/gateway-votes';
import { ActivityService } from './activity.service';
import type { ActivityFigures } from './activity.schemas';
import { ACTIVITY_CACHE_MS } from './activity.types';
import { MAINNET_CALENDAR } from '../common/epoch-calendar';

const votes = (log: GatewayVote[] = []) =>
  ({ drepVotes: vi.fn(() => Promise.resolve(log)) }) as unknown as GatewayVotes;
const cast = (voter: string, ms: number, vote: GatewayVote['vote']) =>
  ({
    tx_hash: voter.padStart(64, '0'),
    cert_index: 0,
    proposal_id: 'gov_action1x',
    proposal_tx_hash: 'aa'.repeat(32),
    proposal_cert_index: 0,
    voter_role: 'drep',
    voter,
    vote,
    epoch: Math.floor(ms / MAINNET_CALENDAR[1]),
    voted_at: new Date(ms).toISOString(),
  }) as GatewayVote;
const empty = (epoch: number): ActivityFigures => ({
  epoch,
  sourceUpdatedAt: null,
  votes: { total: 0, yes: 0, no: 0, abstain: 0 },
  delegations: { count: 0, dreps: 0, lovelace: '0' },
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
      {
        getMetadata: () => ({ tableName: 'drep_timeline_event' }),
        query,
      } as unknown as DataSource,
      new ConfigService({
        CARDANO_NETWORK: 'mainnet',
        CARDANO_EPOCH_ANCHOR_MS: '0',
      }),
      {} as BlockfrostService,
      votes(),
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
  const figures = (log: GatewayVotes) => {
    vi.spyOn(Date, 'now').mockReturnValue(MAINNET_CALENDAR[1] + 10);
    const query = vi.fn().mockResolvedValue([{ figures: empty(1) }]);
    const service = new ActivityService(
      {
        getMetadata: () => ({ tableName: 'drep_timeline_event' }),
        query,
      } as unknown as DataSource,
      new ConfigService({
        CARDANO_NETWORK: 'mainnet',
        CARDANO_EPOCH_ANCHOR_MS: '0',
      }),
      {} as BlockfrostService,
      log,
      {} as GatewayActions,
    );
    return { service, query };
  };

  it('passes each DRep’s latest vote cast in the epoch, never reading proposal_votes', async () => {
    const start = MAINNET_CALENDAR[1];
    const f = figures(
      votes([
        cast('drep1', start - 1, 'yes'),
        cast('drep2', start + 1, 'no'),
        cast('drep2', start + 2, 'abstain'),
      ]),
    );
    await f.service.getFigures();
    const [sql, parameters] = f.query.mock.calls[0] as [string, unknown[]];
    expect(sql).not.toMatch(/proposal_votes/);
    expect(JSON.parse(parameters[3] as string)).toEqual([
      { vote: 'abstain', block_time: new Date(start + 2).toISOString() },
    ]);
  });

  it('is unavailable, never zero, when the votes cannot be read', async () => {
    const f = figures({
      drepVotes: () => Promise.reject(new Error('503')),
    } as unknown as GatewayVotes);
    await expect(f.service.getFigures()).rejects.toThrow('503');
    expect(f.query).not.toHaveBeenCalled();
  });
});

describe('first-page cache expiry', () => {
  afterEach(() => vi.restoreAllMocks());
  const service = () =>
    new ActivityService(
      {
        getMetadata: () => ({ tableName: 'drep_timeline_event' }),
      } as unknown as DataSource,
      new ConfigService({
        CARDANO_NETWORK: 'mainnet',
        CARDANO_EPOCH_ANCHOR_MS: '0',
      }),
      {} as BlockfrostService,
      votes(),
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
