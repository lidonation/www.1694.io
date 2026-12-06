import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cachedChainEpoch,
  currentChainEpoch,
  getProfileMetrics,
  resetProfileMetricsCache,
} from './profile-metrics';
import { DrepService } from 'src/drep/drep.service';

function fixture(previous: string | null = '0', epoch: number | null = 20) {
  const db = {
    query: vi.fn((sql: string) => {
      if (sql.includes('COUNT(DISTINCT stake_address)'))
        return Promise.resolve([{ count: '3' }]);
      if (sql.includes('epoch_no = $2'))
        return Promise.resolve(
          previous === null ? [] : [{ amount_lovelace: previous }],
        );
      return Promise.resolve([
        { drep_id: 'drep', hex: 'a'.repeat(56), amount_lovelace: '10000000' },
        {
          drep_id: 'alias',
          hex: '22' + 'a'.repeat(56),
          amount_lovelace: '10000000',
        },
        { drep_id: 'drep_always_abstain', hex: '', amount_lovelace: '2000000' },
        {
          drep_id: 'drep_always_no_confidence',
          hex: '',
          amount_lovelace: '3000000',
        },
      ]);
    }),
  };
  const chain = { getLatestEpoch: vi.fn().mockResolvedValue({ epoch }) };
  return { db, chain };
}
describe('profile share and previous boundary metrics', () => {
  beforeEach(() => resetProfileMetricsCache());
  it('shares network totals and the chain epoch between profile views', async () => {
    const { db, chain } = fixture();
    await getProfileMetrics(db as never, chain as never, ['drep']);
    const second = await getProfileMetrics(db as never, chain as never, [
      'other',
    ]);
    expect(second).toMatchObject({
      current_epoch: 20,
      total_voting_power: 15,
      total_delegators: 3,
    });
    expect(chain.getLatestEpoch).toHaveBeenCalledTimes(1);
    const network = db.query.mock.calls.filter(
      ([sql]) => !sql.includes('epoch_no = $2'),
    );
    expect(network).toHaveLength(2);
  });
  it('retries figures that could not be computed instead of caching the gap', async () => {
    const db = { query: vi.fn().mockRejectedValue(new Error('offline')) };
    const chain = {
      getLatestEpoch: vi.fn().mockRejectedValue(new Error('offline')),
    };
    await getProfileMetrics(db as never, chain as never, ['drep']);
    await getProfileMetrics(db as never, chain as never, ['drep']);
    expect(chain.getLatestEpoch).toHaveBeenCalledTimes(2);
    expect(db.query).toHaveBeenCalledTimes(4);
  });
  it('includes automatic options in the total, de-duplicates aliases, and preserves previous zero', async () => {
    const { db, chain } = fixture();
    expect(
      await getProfileMetrics(db as never, chain as never, ['drep', 'alias']),
    ).toMatchObject({
      current_epoch: 20,
      total_voting_power: 15,
      total_delegators: 3,
      previous_epoch: { epoch: 19, voting_power: 0 },
      treasury: { totals: null, reason: 'historical_votes_unavailable' },
    });
    expect(db.query).toHaveBeenCalledTimes(3);
  });
  it('omits absent previous data rather than substituting zero', async () => {
    const { db, chain } = fixture(null);
    const metrics = await getProfileMetrics(db as never, chain as never, [
      'new',
    ]);
    expect(metrics.previous_epoch).toEqual({ epoch: 19 });
    expect(metrics.previous_epoch).not.toHaveProperty('live_stake');
    expect(metrics.previous_epoch).not.toHaveProperty('delegators');
  });
  it('keeps the profile usable when figures cannot be computed, without inventing totals', async () => {
    const db = { query: vi.fn().mockRejectedValue(new Error('offline')) };
    const chain = {
      getLatestEpoch: vi.fn().mockRejectedValue(new Error('offline')),
    };
    const metrics = await getProfileMetrics(db as never, chain as never, [
      'drep',
    ]);
    expect(metrics).toEqual({
      current_epoch: null,
      previous_epoch: { epoch: null },
      treasury: { totals: null, reason: 'historical_votes_unavailable' },
    });
  });
  it('returns a nonzero previous voting power in ADA', async () => {
    const { db, chain } = fixture('1234567');
    expect(
      (await getProfileMetrics(db as never, chain as never, ['drep']))
        .previous_epoch.voting_power,
    ).toBe(1.234567);
  });
  it('includes current chain epoch even with an empty delegators list', async () => {
    const service = Object.assign(Object.create(DrepService.prototype), {
      drepRepository: {
        getDrepDelegatorsWithVotingPower: vi
          .fn()
          .mockResolvedValue({ data: [] }),
      },
      blockfrostService: {
        getLatestEpoch: vi.fn().mockResolvedValue({ epoch: 20 }),
      },
    }) as DrepService;
    expect(
      await service.getDrepDelegatorsWithVotingPower('drep', 1, 5),
    ).toEqual({ data: [], currentEpoch: 20 });
  });
});

describe('Preview governance tip source', () => {
  beforeEach(() => {
    resetProfileMetricsCache();
    vi.stubEnv('CARDANO_NETWORK', 'preview');
    vi.stubEnv('GOVERNANCE_TIP_GATEWAY', 'true');
  });
  afterEach(() => {
    resetProfileMetricsCache();
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });
  const makeChain = () => ({
    readGatewayGovernance: vi.fn().mockResolvedValue({
      epoch: 1502,
      data: { network: 'preview', stake_snapshot_epoch: 1503 },
    }),
    getLatestEpoch: vi.fn().mockResolvedValue({ epoch: 42 }),
  });

  it('uses the indexed epoch, coalesces requests and refreshes after a minute', async () => {
    vi.useFakeTimers();
    const chain = makeChain();
    const read = () => cachedChainEpoch(chain as never);
    expect(
      await Promise.all([read(), currentChainEpoch(chain as never)]),
    ).toEqual([1502, 1502]);
    await expect(currentChainEpoch(chain as never)).resolves.toBe(1502);
    expect(chain.readGatewayGovernance).toHaveBeenCalledExactlyOnceWith('tip');
    expect(chain.getLatestEpoch).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60_000);
    await expect(read()).resolves.toBe(1502);
    expect(chain.readGatewayGovernance).toHaveBeenCalledTimes(2);
  });

  it('returns unknown on wrong network, invalid epoch or 503, retries and never falls back', async () => {
    const chain = makeChain();
    chain.readGatewayGovernance
      .mockResolvedValueOnce({ epoch: 1502, data: { network: 'mainnet' } })
      .mockResolvedValueOnce({ epoch: -1, data: { network: 'preview' } })
      .mockRejectedValueOnce(new Error('503'));
    const read = () => cachedChainEpoch(chain as never);
    for (let i = 0; i < 3; i++) await expect(read()).resolves.toBeNull();
    await expect(read()).resolves.toBe(1502);
    expect(chain.getLatestEpoch).not.toHaveBeenCalled();
  });

  it('names the network a mismatched tip came from', async () => {
    const chain = makeChain();
    chain.readGatewayGovernance.mockResolvedValueOnce({
      epoch: 1502,
      data: { network: 'mainnet' },
    });
    const onError = vi.fn();
    await expect(
      currentChainEpoch(chain as never, onError),
    ).resolves.toBeNull();
    expect(onError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        message: 'Governance tip network "mainnet" is not preview',
      }),
    );
  });

  it('reports a shared gateway error to direct callers and retries after failure', async () => {
    const chain = makeChain();
    const failure = new Error('503');
    const onError = vi.fn();
    chain.readGatewayGovernance.mockRejectedValueOnce(failure);
    expect(
      await Promise.all([
        cachedChainEpoch(chain as never),
        currentChainEpoch(chain as never, onError),
      ]),
    ).toEqual([null, null]);
    expect(onError).toHaveBeenCalledExactlyOnceWith(failure);
    expect(chain.readGatewayGovernance).toHaveBeenCalledTimes(1);
    await expect(cachedChainEpoch(chain as never)).resolves.toBe(1502);
    expect(chain.getLatestEpoch).not.toHaveBeenCalled();
  });

  it.each([
    ['preview', 'false'],
    ['mainnet', 'true'],
  ])(
    'keeps the existing source on %s with switch %s',
    async (network, enabled) => {
      vi.stubEnv('CARDANO_NETWORK', network);
      vi.stubEnv('GOVERNANCE_TIP_GATEWAY', enabled);
      const chain = makeChain();
      await expect(currentChainEpoch(chain as never)).resolves.toBe(42);
      await expect(currentChainEpoch(chain as never)).resolves.toBe(42);
      expect(chain.getLatestEpoch).toHaveBeenCalledTimes(2);
      expect(chain.readGatewayGovernance).not.toHaveBeenCalled();
    },
  );
});
