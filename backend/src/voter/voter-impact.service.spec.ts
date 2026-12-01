import { describe, expect, it, vi } from 'vitest';
import { HttpException } from '@nestjs/common';
import { VoterService } from './voter.service';
import { IMPACT_HISTORY_SQL, IMPACT_VOTES_SQL } from './voter-impact';
import { voterGovActionsQuerySchema } from './voter.schemas';

function fixture() {
  const query = vi.fn((sql: string) => {
    if (sql === IMPACT_HISTORY_SQL) return Promise.resolve([]);
    if (sql === IMPACT_VOTES_SQL)
      return Promise.resolve([
        { rows: [], total_items: 0, actions: 0, by_drep: [] },
      ]);
    return Promise.resolve([]);
  });
  const chain = {
    getStakeAddressInfo: vi.fn().mockResolvedValue({ drep_id: null }),
    getLatestBlock: vi.fn().mockResolvedValue({ epoch: 20 }),
  };
  const history = { load: vi.fn().mockResolvedValue(null) };
  return {
    history,
    query,
    chain,
    service: new VoterService(
      { query } as never,
      chain as never,
      history as never,
    ),
  };
}
describe('impact API', () => {
  it('does not present missing history as never delegated or invented aggregate zeros', async () => {
    const { service } = fixture();
    expect(
      await service.getGovActions('stake_test1address', 1, 6),
    ).toMatchObject({
      data: [],
      totalItems: 0,
      history: {
        coverage: 'observed',
        state: 'unknown',
        reason: 'historical_coverage_unverified',
      },
      aggregates: {
        byType: null,
        treasury: null,
        reason: 'historical_votes_unavailable',
      },
      chainEpoch: 20,
      epoch: null,
      updatedAt: null,
    });
  });
  it('reads observed history while the current delegation is still loading', async () => {
    const { service, query, chain } = fixture();
    let release: (value: { drep_id: null }) => void = () => undefined;
    chain.getStakeAddressInfo.mockReturnValue(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    const pending = service.getGovActions('stake_test1address', 1, 6);
    await vi.waitFor(() =>
      expect(query).toHaveBeenCalledWith(IMPACT_HISTORY_SQL, [
        'stake_test1address',
      ]),
    );
    release({ drep_id: null });
    await expect(pending).resolves.toMatchObject({ totalItems: 0 });
  });
  it('rejects raw identities deliberately instead of selecting an unrelated delegator', async () => {
    const { service, query } = fixture();
    await expect(service.getGovActions('deadbeef', 1, 6)).rejects.toMatchObject(
      { status: 400 },
    );
    expect(query).not.toHaveBeenCalled();
  });
  it('retains direct DRep queries with no fabricated delegation period', async () => {
    const { service, query } = fixture();
    const result = await service.getGovActions(
      'drep1example',
      2,
      5,
      'drep1filter',
    );
    expect(result).toMatchObject({
      currentPage: 2,
      itemsPerPage: 5,
      history: { coverage: 'not_applicable' },
      periods: [],
    });
    expect(query).toHaveBeenCalledWith(
      IMPACT_VOTES_SQL,
      expect.arrayContaining(['drep1example', 'drep1filter', 5, 5]),
    );
  });
  it('validates the optional scalar DRep filter without accepting arrays or blank values', () => {
    expect(
      voterGovActionsQuerySchema.parse({ drep: 'drep1filter' }),
    ).toMatchObject({ drep: 'drep1filter', page: 1, perPage: 6 });
    for (const drep of ['', ['a', 'b'], ' '.repeat(4), 'x'.repeat(513)])
      expect(voterGovActionsQuerySchema.safeParse({ drep }).success).toBe(
        false,
      );
  });
  it('retains HTTP failures and fails closed when the database is unavailable', async () => {
    const { service, query } = fixture();
    query.mockRejectedValueOnce(new HttpException('unavailable', 503));
    await expect(
      service.getGovActions('drep1example', 1, 6),
    ).rejects.toMatchObject({ status: 503 });
  });
});

describe('complete impact history contract', () => {
  it('returns never_delegated only for a successful complete empty chain history', async () => {
    const { service, history } = fixture();
    history.load.mockResolvedValue([]);
    expect(
      await service.getGovActions('stake_test1address', 1, 6),
    ).toMatchObject({
      history: { coverage: 'complete', state: 'never_delegated', reason: null },
      periods: [],
    });
  });
  it('keeps observed delegation evidence, never never_delegated, when the complete source is unavailable', async () => {
    const { service, history, chain } = fixture();
    chain.getStakeAddressInfo.mockResolvedValue({
      drep_id: 'drep_always_abstain',
    });
    history.load.mockResolvedValue(null);
    expect(
      await service.getGovActions('stake_test1address', 1, 6),
    ).toMatchObject({
      history: {
        coverage: 'observed',
        state: 'delegated',
        reason: 'historical_coverage_unverified',
      },
    });
  });
});
