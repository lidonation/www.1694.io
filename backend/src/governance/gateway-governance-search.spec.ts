import { describe, expect, it, vi } from 'vitest';
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';
import { canonicalActionId } from './action-id';
import { searchGovernance } from './gateway-governance-search';

const filters = { type: 'proposal', sort: 'newest' } as const;
const hit = (n: number) => {
  const tx_hash = n.toString(16).padStart(64, '0');
  return {
    type: 'proposal',
    id: canonicalActionId(`${tx_hash}#256`),
    tx_hash,
    cert_index: 256,
    title: null,
    metadata_status: 'missing',
    action_type: 'info_action',
    status: 'voting_open',
  };
};
const page = (
  data: ReturnType<typeof hit>[],
  total: number,
  next_cursor: string | null,
) => ({
  source: 'dbsync',
  epoch: 50,
  slot: 111,
  block_height: null,
  updated_at: '2026-12-09T08:30:00Z',
  metadata_coverage: 'indexed_only',
  data,
  total,
  next_cursor,
});
const numbered = (data: ReturnType<typeof hit>[], total: number) => {
  const answer: Partial<ReturnType<typeof page>> = page(data, total, null);
  delete answer.next_cursor;
  return {
    ...answer,
    pagination: {
      page: 5,
      limit: 10,
      total,
      total_pages: Math.ceil(total / 10),
    },
    snapshot: 'signed-pin',
  };
};
const mock = () => ({ readGatewayGovernance: vi.fn() });

describe('v2 governance search consumer', () => {
  it('reads page 5 once with all filters and preserves gateway totals and order', async () => {
    const gateway = mock();
    const query = {
      ...filters,
      action_type: 'info_action',
      action_status: 'voting_open',
    } as const;
    gateway.readGatewayGovernance.mockResolvedValue(
      numbered([hit(42), hit(41)], 42),
    );
    expect(
      await searchGovernance(gateway, ' annual budget ', query, {
        offset: 40,
        size: 10,
      }),
    ).toMatchObject({ hits: [hit(42), hit(41)], total: 42, epoch: 50 });
    expect(gateway.readGatewayGovernance).toHaveBeenCalledExactlyOnceWith(
      'search',
      { q: 'annual budget', ...query, page: 5, limit: 10 },
      expect.any(AbortSignal),
    );
  });

  it('keeps the gateway total for an empty page past the end', async () => {
    const gateway = mock();
    gateway.readGatewayGovernance.mockResolvedValue(numbered([], 19));
    expect(
      await searchGovernance(gateway, 'ab', filters, { offset: 40, size: 10 }),
    ).toMatchObject({ hits: [], total: 19 });
    expect(gateway.readGatewayGovernance).toHaveBeenCalledOnce();
  });

  it.each([
    page([hit(1)], 1, null),
    {
      ...numbered([], 19),
      pagination: { page: 4, limit: 10, total: 19, total_pages: 2 },
    },
    { ...numbered([], 19), total: 18 },
    { ...numbered([], 19), next_cursor: null },
    numbered([hit(1)], 42),
    numbered([hit(1), hit(1)], 42),
  ])(
    'rejects a malformed numbered reply without a cursor retry',
    async (reply) => {
      const gateway = mock();
      gateway.readGatewayGovernance.mockResolvedValue(reply);
      await expect(
        searchGovernance(gateway, 'ab', filters, { offset: 40, size: 10 }),
      ).rejects.toMatchObject({ status: 503 });
      expect(gateway.readGatewayGovernance).toHaveBeenCalledOnce();
    },
  );

  it.each([
    [400, 400],
    [409, 503],
    [503, 503],
  ])(
    'maps a numbered gateway %i to %i without a cursor retry',
    async (gatewayStatus, status) => {
      const gateway = mock();
      gateway.readGatewayGovernance.mockRejectedValue(
        new GatewayGovernanceUnavailable('search', gatewayStatus),
      );
      await expect(
        searchGovernance(gateway, 'ab', filters, { offset: 40, size: 10 }),
      ).rejects.toMatchObject({ status });
      expect(gateway.readGatewayGovernance).toHaveBeenCalledOnce();
    },
  );

  it('retains the cursor path for a public page size above the gateway cap', async () => {
    const gateway = mock();
    const first = Array.from({ length: 50 }, (_, i) => hit(i));
    gateway.readGatewayGovernance
      .mockResolvedValueOnce(page(first, 52, 'token'))
      .mockResolvedValueOnce(page([hit(51), hit(50)], 52, null));
    expect(
      await searchGovernance(gateway, 'ab', filters, { offset: 0, size: 100 }),
    ).toMatchObject({ hits: [...first, hit(51), hit(50)], total: 52 });
    expect(gateway.readGatewayGovernance).toHaveBeenNthCalledWith(
      2,
      'search',
      { q: 'ab', ...filters, limit: 50, after: 'token' },
      expect.any(AbortSignal),
    );
  });

  it('restarts on 409 and discards hits from the original view', async () => {
    const gateway = mock();
    gateway.readGatewayGovernance
      .mockResolvedValueOnce(page([hit(1)], 2, 'old'))
      .mockRejectedValueOnce(new GatewayGovernanceUnavailable('search', 409))
      .mockResolvedValueOnce({ ...page([hit(2), hit(3)], 2, null), slot: 112 });
    expect(await searchGovernance(gateway, 'ab', filters)).toMatchObject({
      hits: [hit(2), hit(3)],
      total: 2,
    });
    expect(gateway.readGatewayGovernance).toHaveBeenNthCalledWith(
      3,
      'search',
      {
        q: 'ab',
        ...filters,
        limit: 50,
      },
      expect.any(AbortSignal),
    );
  });

  it('rejects contradictory cursor chains and old top-N responses', async () => {
    const gateway = mock();
    gateway.readGatewayGovernance
      .mockResolvedValueOnce(page([hit(1)], 2, 'cursor'))
      .mockResolvedValueOnce({ ...page([hit(2)], 2, null), slot: 112 })
      .mockResolvedValueOnce({ data: [hit(1)], epoch: 50, source: 'dbsync' });
    await expect(
      searchGovernance(gateway, 'ab', filters),
    ).rejects.toMatchObject({ status: 503 });
    await expect(
      searchGovernance(gateway, 'ab', filters),
    ).rejects.toMatchObject({ status: 503 });
  });

  it('distinguishes an empty result, gateway failures, and bad input', async () => {
    const gateway = mock();
    await expect(
      searchGovernance(gateway, 'a%', filters),
    ).rejects.toMatchObject({ status: 400 });
    expect(gateway.readGatewayGovernance).not.toHaveBeenCalled();
    gateway.readGatewayGovernance
      .mockResolvedValueOnce(page([], 0, null))
      .mockRejectedValueOnce(new GatewayGovernanceUnavailable('search', 400))
      .mockRejectedValueOnce(new GatewayGovernanceUnavailable('search', 503));
    expect(await searchGovernance(gateway, '日本', filters)).toMatchObject({
      hits: [],
      total: 0,
    });
    await expect(
      searchGovernance(gateway, 'aabb#01', filters),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      searchGovernance(gateway, 'ab', filters),
    ).rejects.toMatchObject({ status: 503 });
  });
});
