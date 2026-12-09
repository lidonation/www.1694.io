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
const mock = () => ({ readGatewayGovernance: vi.fn() });

describe('v2 governance search consumer', () => {
  it('reads past 50 for numbered pages and preserves exact totals and hit order', async () => {
    const gateway = mock();
    const first = Array.from({ length: 50 }, (_, i) => hit(i));
    gateway.readGatewayGovernance
      .mockResolvedValueOnce(page(first, 52, 'token'))
      .mockResolvedValueOnce(page([hit(51), hit(50)], 52, null));
    expect(
      await searchGovernance(gateway, ' annual budget ', filters, {
        offset: 50,
        size: 50,
      }),
    ).toMatchObject({
      hits: [hit(51), hit(50)],
      total: 52,
      epoch: 50,
    });
    expect(gateway.readGatewayGovernance).toHaveBeenNthCalledWith(
      2,
      'search',
      {
        q: 'annual budget',
        ...filters,
        limit: 50,
        after: 'token',
      },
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
