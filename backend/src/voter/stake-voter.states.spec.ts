import { HttpException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { loadStakeVoter } from './stake-voter';

function load(
  info: unknown,
  rows: unknown[] = [],
  snapshot: unknown[] = [],
  failHistory = false,
) {
  const chain = {
    getStakeAddressInfo: () =>
      info instanceof Error ? Promise.reject(info) : Promise.resolve(info),
  };
  const db = {
    query: vi.fn((sql: string) => {
      if (!sql.includes('FROM drep_timeline_event'))
        return Promise.resolve(snapshot);
      if (failHistory) return Promise.reject(new Error('offline'));
      return Promise.resolve(rows);
    }),
  };
  return loadStakeVoter('stake_test1example', db as never, chain as never);
}

describe('voter page data states', () => {
  it('returns 404 only for an unknown provider record without local evidence', async () => {
    await expect(load(new HttpException('missing', 404))).rejects.toMatchObject(
      { status: 404 },
    );
    const historical = await load(new HttpException('missing', 404), [
      { drep_id: 'old' },
    ]);
    expect(historical.history_available).toBe(true);
    expect(historical.current_delegation.source).toBe('unavailable');
  });
  it('does not call an outage with no evidence an empty voter or not found', async () => {
    await expect(load(new Error('offline'))).rejects.toMatchObject({
      status: 503,
    });
    await expect(
      load(new HttpException('missing', 404), [], [], true),
    ).rejects.toMatchObject({ status: 503 });
  });
  it('preserves live data but labels failed history unavailable', async () => {
    const value = await load(
      { drep_id: null, controlled_amount: '0' },
      [],
      [],
      true,
    );
    expect(value.total_stake).toBe(0);
    expect(value.history_available).toBe(false);
    expect(value.delegationHistory).toEqual([]);
  });
  it('keeps a known never-delegated zero distinct from unavailable', async () => {
    const value = await load({ drep_id: null, controlled_amount: '0' });
    expect(value.history_available).toBe(true);
    expect(value.current_delegation.kind).toBe('none');
  });
  it('does not invent a delegation date from a snapshot refresh time or a DRep name', async () => {
    const value = await load(
      { drep_id: 'new', controlled_amount: '0' },
      [],
      [{ drep_id: 'new', timestamp: '2026-01-01', given_name: null }],
    );
    expect(value.delegationHistory[0].timestamp).toBeUndefined();
    expect(value.delegationHistory[0]).not.toHaveProperty('drep_name', 'DRep');
  });
});
