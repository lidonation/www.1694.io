import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { ActivityService } from './activity.service';
import type { ActivityFigures } from './activity.schemas';
import {
  ACTIVITY_CACHE_MS,
  ACTIVITY_EPOCH_DURATION_MS,
} from './activity.types';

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
      .mockReturnValue(ACTIVITY_EPOCH_DURATION_MS - 1);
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
      new ConfigService({ CARDANO_EPOCH_ANCHOR_MS: '0' }),
      {} as BlockfrostService,
    );
    const first = service.getFigures();
    clock.mockReturnValue(ACTIVITY_EPOCH_DURATION_MS);
    expect(await service.getFigures()).toEqual(empty(1));
    finishOld([{ figures: empty(0) }]);
    expect(await first).toEqual(empty(0));
    expect(await service.getFigures()).toEqual(empty(1));
    expect(query).toHaveBeenCalledTimes(2);
  });
});

describe('first-page cache expiry', () => {
  afterEach(() => vi.restoreAllMocks());
  const service = () =>
    new ActivityService(
      {
        getMetadata: () => ({ tableName: 'drep_timeline_event' }),
      } as unknown as DataSource,
      new ConfigService({ CARDANO_EPOCH_ANCHOR_MS: '0' }),
      {} as BlockfrostService,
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
