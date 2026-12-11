import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cachedChainEpoch,
  getProfileMetrics,
  FAILED_TIP_MS,
  resetProfileMetricsCache,
} from './profile-metrics';
import { DrepService } from 'src/drep/drep.service';

const tip = (epoch: number | null, network = 'preview') => ({
  source: 'dbsync',
  epoch,
  block_height: 1,
  slot: 1,
  updated_at: '2026-12-05T00:00:00Z',
  data: { network, stake_snapshot_epoch: 1503 },
  next_cursor: null,
});
const offline = () => ({
  readGatewayGovernance: vi.fn().mockRejectedValue(new Error('offline')),
});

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
  const chain = {
    readGatewayGovernance: vi.fn().mockResolvedValue(tip(epoch)),
  };
  return { db, chain };
}
beforeEach(() => {
  resetProfileMetricsCache();
  vi.stubEnv('CARDANO_NETWORK', 'preview');
});
afterEach(() => {
  resetProfileMetricsCache();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe('profile share and previous boundary metrics', () => {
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
    expect(chain.readGatewayGovernance).toHaveBeenCalledExactlyOnceWith('tip');
    const network = db.query.mock.calls.filter(
      ([sql]) => !sql.includes('epoch_no = $2'),
    );
    expect(network).toHaveLength(2);
  });
  it('retries figures that could not be computed instead of caching the gap', async () => {
    vi.useFakeTimers();
    const db = { query: vi.fn().mockRejectedValue(new Error('offline')) };
    const chain = offline();
    await getProfileMetrics(db as never, chain as never, ['drep']);
    await vi.advanceTimersByTimeAsync(FAILED_TIP_MS);
    await getProfileMetrics(db as never, chain as never, ['drep']);
    expect(chain.readGatewayGovernance).toHaveBeenCalledTimes(2);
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
    const chain = offline();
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
      blockfrostService: {
        readGatewayGovernance: vi.fn((route: string) =>
          Promise.resolve(
            route === 'tip'
              ? tip(20)
              : {
                  ...tip(20),
                  data: { stake_epoch: 19, items: [] },
                  next_cursor: null,
                },
          ),
        ),
      },
    }) as DrepService;
    expect(
      await service.getDrepDelegatorsPage('drep', { order: 'desc', limit: 5 }),
    ).toMatchObject({ data: [], nextCursor: null, currentEpoch: 20 });
  });
});

describe('gateway governance tip source', () => {
  const makeChain = () => ({
    readGatewayGovernance: vi.fn().mockResolvedValue(tip(1502)),
  });

  it('uses the envelope epoch, coalesces requests and refreshes after a minute', async () => {
    vi.useFakeTimers();
    const chain = makeChain();
    const read = () => cachedChainEpoch(chain as never);
    expect(
      await Promise.all([read(), cachedChainEpoch(chain as never)]),
    ).toEqual([1502, 1502]);
    await expect(cachedChainEpoch(chain as never)).resolves.toBe(1502);
    expect(chain.readGatewayGovernance).toHaveBeenCalledExactlyOnceWith('tip');
    await vi.advanceTimersByTimeAsync(60_000);
    await expect(read()).resolves.toBe(1502);
    expect(chain.readGatewayGovernance).toHaveBeenCalledTimes(2);
  });

  it('returns unknown on wrong network, invalid epoch or 503, holding each failure before a retry', async () => {
    vi.useFakeTimers();
    const chain = makeChain();
    chain.readGatewayGovernance
      .mockResolvedValueOnce(tip(1502, 'mainnet'))
      .mockResolvedValueOnce(tip(-1))
      .mockRejectedValueOnce(new Error('503'));
    const read = () => cachedChainEpoch(chain as never);
    for (let i = 0; i < 3; i++) {
      await expect(read()).resolves.toBeNull();
      await expect(read()).resolves.toBeNull();
      await vi.advanceTimersByTimeAsync(FAILED_TIP_MS);
    }
    expect(chain.readGatewayGovernance).toHaveBeenCalledTimes(3);
    await expect(read()).resolves.toBe(1502);
  });

  it('refuses a tip when CARDANO_NETWORK is not preview or mainnet', async () => {
    vi.stubEnv('CARDANO_NETWORK', '');
    const chain = makeChain();
    chain.readGatewayGovernance.mockResolvedValue(tip(1502));
    const onError = vi.fn();
    await expect(cachedChainEpoch(chain as never, onError)).resolves.toBeNull();
    expect(chain.readGatewayGovernance).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'CARDANO_NETWORK must be preview or mainnet',
      }),
    );
  });

  it('names the network a mismatched tip came from', async () => {
    const chain = makeChain();
    chain.readGatewayGovernance.mockResolvedValueOnce(tip(1502, 'mainnet'));
    const onError = vi.fn();
    await expect(cachedChainEpoch(chain as never, onError)).resolves.toBeNull();
    expect(onError).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        message: 'Governance tip network "mainnet" is not preview',
      }),
    );
  });

  it('reports a shared gateway error to direct callers and retries after the hold', async () => {
    vi.useFakeTimers();
    const chain = makeChain();
    const failure = new Error('503');
    const onError = vi.fn();
    chain.readGatewayGovernance.mockRejectedValueOnce(failure);
    expect(
      await Promise.all([
        cachedChainEpoch(chain as never),
        cachedChainEpoch(chain as never, onError),
      ]),
    ).toEqual([null, null]);
    expect(onError).toHaveBeenCalledExactlyOnceWith(failure);
    expect(chain.readGatewayGovernance).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(FAILED_TIP_MS);
    await expect(cachedChainEpoch(chain as never)).resolves.toBe(1502);
  });

  it('reads the gateway tip on mainnet too', async () => {
    vi.stubEnv('CARDANO_NETWORK', 'mainnet');
    const chain = makeChain();
    chain.readGatewayGovernance.mockResolvedValue(tip(1502, 'mainnet'));
    await expect(cachedChainEpoch(chain as never)).resolves.toBe(1502);
    expect(chain.readGatewayGovernance).toHaveBeenCalledExactlyOnceWith('tip');
  });
});
