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

const figures = vi.hoisted(() => vi.fn());
vi.mock('./pinned-drep-directory', () => ({
  getStandaloneDRepFigures: figures,
}));

const DREP = 'drep14wfnrtvjtkfqmj80n082yd97zqjl6r4y3zh55dqaj73zxypxf7z';
function fixture(previous: string | null = '0', epoch: number | null = 20) {
  figures.mockResolvedValue({
    totalVotingPower: 25,
    totalRegisteredStakeAddresses: 3,
  });
  const chain = {
    readGatewayGovernance: vi.fn((route: string, query?: unknown) => {
      if (route === 'tip') return Promise.resolve(tip(epoch));
      return Promise.resolve({
        ...tip(epoch),
        data:
          previous === null
            ? []
            : [
                {
                  epoch: (query as { from: number }).from,
                  amount: previous,
                  active_until: null,
                  active: true,
                },
              ],
      });
    }),
  };
  return { chain };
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
  it('reads network totals from the gateway directory figures and the previous power from DRep history', async () => {
    const { chain } = fixture('1234567');
    const metrics = await getProfileMetrics(chain as never, DREP);
    expect(metrics).toEqual({
      current_epoch: 20,
      total_voting_power: 25,
      total_delegators: 3,
      previous_epoch: { epoch: 19, voting_power: 1.234567 },
      treasury: { totals: null, reason: 'historical_votes_unavailable' },
    });
    expect(chain.readGatewayGovernance).toHaveBeenCalledWith(
      `dreps/${DREP}/history`,
      { from: 19, to: 19 },
    );
  });

  it('preserves a previous zero and omits an absent previous epoch', async () => {
    expect(
      (await getProfileMetrics(fixture('0').chain as never, DREP))
        .previous_epoch,
    ).toEqual({ epoch: 19, voting_power: 0 });
    resetProfileMetricsCache();
    expect(
      (await getProfileMetrics(fixture(null).chain as never, DREP))
        .previous_epoch,
    ).toEqual({ epoch: 19 });
  });

  it('keeps the profile usable when the gateway cannot answer, without inventing totals', async () => {
    figures.mockRejectedValue(new Error('offline'));
    const metrics = await getProfileMetrics(offline() as never, DREP);
    expect(metrics).toEqual({
      current_epoch: null,
      previous_epoch: { epoch: null },
      treasury: { totals: null, reason: 'historical_votes_unavailable' },
    });
  });

  it('names why treasury totals are missing for retired DReps and automatic options', async () => {
    expect(
      (await getProfileMetrics(fixture().chain as never, DREP, true)).treasury
        .reason,
    ).toBe('retired');
    expect(
      (await getProfileMetrics(fixture().chain as never, 'drep_always_abstain'))
        .treasury.reason,
    ).toBe('automatic_option');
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
