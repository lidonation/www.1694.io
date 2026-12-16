import { describe, expect, it, vi } from 'vitest';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { GatewayGovernanceEnvelope } from '../blockfrost/gateway-governance';
import type { ChainCache } from '../governance/gateway-actions';
import { GatewayTreasuryDonations } from './gateway-treasury-donations';

const donation = (id: number, epoch = 614) => ({
  tx_hash: id.toString(16).padStart(64, '0'),
  epoch,
  at: '2026-12-02T10:06:00Z',
  amount: '1000000',
});
const page = (
  data: unknown[] = [donation(1)],
  next_cursor: string | null = null,
): GatewayGovernanceEnvelope<unknown> => ({
  source: 'dbsync',
  history: 'unverified',
  freshness: 'current',
  epoch: 615,
  block_height: 100,
  slot: 1000,
  updated_at: '2026-12-02T10:07:00Z',
  data,
  next_cursor,
});
function setup() {
  const values = new Map<string, unknown>();
  const cache = {
    get: vi.fn((key: string): Promise<unknown> =>
      Promise.resolve(values.get(key) ?? null),
    ),
    set: vi.fn((key: string, value: unknown, _ttl?: number) => {
      values.set(key, value);
      return Promise.resolve();
    }),
  };
  const adapter: ChainCache = {
    get: <T>(key: string) => cache.get(key) as Promise<T | null>,
    set: cache.set,
  };
  const chain = { readGatewayGovernance: vi.fn().mockResolvedValue(page()) };
  const reader = new GatewayTreasuryDonations(
    chain as unknown as BlockfrostService,
    adapter,
  );
  return { reader, chain, cache, values };
}

describe('GatewayTreasuryDonations read limits and isolation', () => {
  it('caps at four 50-row pages, preserves exact subtotals and flags truncation', async () => {
    const { reader, chain } = setup();
    for (let index = 0; index < 4; index++) {
      chain.readGatewayGovernance.mockResolvedValueOnce(
        page(
          Array.from({ length: 50 }, (_, row) => donation(index * 50 + row)),
          `cursor-${index}`,
        ),
      );
    }
    const result = await reader.read(612, 615);
    expect(chain.readGatewayGovernance).toHaveBeenCalledTimes(4);
    expect(result.status).toBe('partial');
    expect(result.reasons).toContain('donation_page_limit');
    expect(result.data?.rows).toHaveLength(200);
    expect(result.data?.series).toEqual([{ epoch: 614, amount: '200000000' }]);
    const calls = chain.readGatewayGovernance.mock.calls;
    const signal: unknown = calls[0][2];
    expect(signal).toBeInstanceOf(AbortSignal);
    for (let index = 0; index < calls.length; index++) {
      expect(calls[index]).toEqual([
        'treasury/donations',
        index === 0
          ? { limit: 50 }
          : { limit: 50, after: `cursor-${index - 1}` },
        signal,
      ]);
    }
  });

  it('does not label an older cap as truncating a fully traversed selected range', async () => {
    const { reader, chain } = setup();
    for (let index = 0; index < 4; index++) {
      chain.readGatewayGovernance.mockResolvedValueOnce(
        page([donation(index, 614 - index)], `cursor-${index}`),
      );
    }
    const result = await reader.read(613, 614);
    expect(result.reasons).not.toContain('donation_page_limit');
    expect(result.status).toBe('partial');
    expect(result.data?.series).toEqual([
      { epoch: 613, amount: '1000000' },
      { epoch: 614, amount: '1000000' },
    ]);
  });

  it('coalesces overlapping reads but filters their ranges independently', async () => {
    const { reader, chain } = setup();
    let resolve!: (value: GatewayGovernanceEnvelope<unknown>) => void;
    chain.readGatewayGovernance.mockReturnValueOnce(
      new Promise<GatewayGovernanceEnvelope<unknown>>((done) => {
        resolve = done;
      }),
    );
    const first = reader.read(614, 614);
    const second = reader.read(613, 613);
    await vi.waitFor(() =>
      expect(chain.readGatewayGovernance).toHaveBeenCalledTimes(1),
    );
    resolve(page([donation(1, 614), donation(2, 613)]));
    expect((await first).data?.series).toEqual([
      { epoch: 614, amount: '1000000' },
    ]);
    expect((await second).data?.series).toEqual([
      { epoch: 613, amount: '1000000' },
    ]);
  });

  it('caches the unfiltered snapshot for 60 seconds and reloads after expiry', async () => {
    const { reader, chain, cache, values } = setup();
    await reader.read(614, 614);
    expect((await reader.read(610, 611)).data).toBeNull();
    expect(chain.readGatewayGovernance).toHaveBeenCalledTimes(1);
    expect(cache.set.mock.calls[0][1]).toMatchObject({
      snapshot: { rows: [{ epoch: 614 }] },
    });
    expect(cache.set.mock.calls[0][2]).toBe(60);
    values.clear();
    await reader.read(614, 614);
    expect(chain.readGatewayGovernance).toHaveBeenCalledTimes(2);
  });

  it('negatively caches failed reads, then recovers after cache expiry', async () => {
    const { reader, chain, cache, values } = setup();
    chain.readGatewayGovernance.mockRejectedValueOnce(new Error('offline'));
    expect((await reader.read(612, 615)).status).toBe('unavailable');
    expect((await reader.read(612, 615)).status).toBe('unavailable');
    expect(chain.readGatewayGovernance).toHaveBeenCalledTimes(1);
    expect(cache.set).toHaveBeenCalledWith(
      expect.any(String),
      { snapshot: null },
      60,
    );
    values.clear();
    expect((await reader.read(612, 615)).status).toBe('partial');
    expect(chain.readGatewayGovernance).toHaveBeenCalledTimes(2);
  });

  it('keeps valid chain evidence when both cache operations fail', async () => {
    const { reader, cache } = setup();
    cache.get.mockRejectedValue(new Error('cache down'));
    cache.set.mockRejectedValue(new Error('cache down'));
    expect((await reader.read(612, 615)).status).toBe('partial');
  });

  it('keeps observed donations from stale pages as a partial subtotal', async () => {
    const { reader, chain } = setup();
    chain.readGatewayGovernance
      .mockResolvedValueOnce({
        ...page([donation(1)], 'next'),
        freshness: 'stale',
      })
      .mockResolvedValueOnce({
        ...page([donation(2, 613)]),
        freshness: 'stale',
      });
    expect(await reader.read(611, 617)).toMatchObject({
      status: 'partial',
      source: { latestEpoch: 615, readAt: '2026-12-02T10:07:00.000Z' },
      data: {
        series: [
          { epoch: 613, amount: '1000000' },
          { epoch: 614, amount: '1000000' },
        ],
      },
    });
  });

  it.each([
    ['negative amount', page([{ ...donation(1), amount: '-1' }])],
    ['invalid transaction', page([{ ...donation(1), tx_hash: 'not-a-hash' }])],
    ['invalid date', page([{ ...donation(1), at: 'not-a-date' }])],
    ['future epoch', page([donation(1, 616)])],
    ['after snapshot', page([{ ...donation(1), at: '2099-01-01T00:00:00Z' }])],
    ['negative cursor', page([{ ...donation(1), at: '1969-12-31T23:59:59Z' }])],
    ['ascending epochs', page([donation(1, 613), donation(2, 614)])],
    [
      'oversized page',
      page(Array.from({ length: 51 }, (_, index) => donation(index))),
    ],
    ['missing continuation', { ...page(), next_cursor: undefined }],
  ])('rejects %s without emitting a subtotal', async (_label, answer) => {
    const { reader, chain } = setup();
    chain.readGatewayGovernance.mockResolvedValueOnce(answer);
    expect(await reader.read(610, 615)).toMatchObject({
      status: 'unavailable',
      data: null,
    });
  });

  it('discards the first page when a continuation fails', async () => {
    const { reader, chain } = setup();
    chain.readGatewayGovernance
      .mockResolvedValueOnce(page([donation(1)], 'next'))
      .mockRejectedValueOnce(new Error('continuation unavailable'));
    expect(await reader.read(612, 615)).toMatchObject({
      status: 'unavailable',
      data: null,
    });
  });

  it('rejects a repeated cursor even when its transactions differ', async () => {
    const { reader, chain } = setup();
    chain.readGatewayGovernance
      .mockResolvedValueOnce(page([donation(1)], 'same'))
      .mockResolvedValueOnce(page([donation(2)], 'same'));
    expect(await reader.read(612, 615)).toMatchObject({
      status: 'unavailable',
      data: null,
    });
    expect(chain.readGatewayGovernance).toHaveBeenCalledTimes(2);
  });
});
