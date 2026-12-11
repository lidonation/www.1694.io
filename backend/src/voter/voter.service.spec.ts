import { describe, expect, it, vi } from 'vitest';
import { bech32 } from 'bech32';
import { HttpException } from '@nestjs/common';
import { GatewayGovernanceUnavailable } from 'src/blockfrost/gateway-governance';
import { VoterService } from './voter.service';

const stake = 'stake_test1voter';
const id = (c: string, header = '22') =>
  bech32.encode(
    'drep',
    bech32.toWords(Buffer.from(`${header}${c.repeat(56).slice(0, 56)}`, 'hex')),
    128,
  );
const NEW = id('a');
const OLD = id('b');
const delegation = (to: string, tx: string, epoch: number) => ({
  kind: 'drep',
  delegated_to: to,
  tx_hash: tx.repeat(64).slice(0, 64),
  epoch,
  slot: epoch * 100,
  at: new Date(Date.UTC(2026, 0, epoch)).toISOString(),
});
const history = [
  delegation(NEW, '1', 10),
  delegation(OLD, '2', 11),
  delegation(NEW, '3', 12),
];

function service(chain: Record<string, unknown>, query = vi.fn()) {
  return new VoterService(
    { query } as never,
    chain as never,
    { snapshot: vi.fn() } as never,
    {
      names: vi.fn((ids: string[]) =>
        Promise.resolve(new Map(ids.map((x) => [x, null]))),
      ),
    } as never,
    { load: vi.fn() } as never,
  );
}
function fixture(info: unknown, rows: unknown[] | Error = history) {
  return service({
    getStakeAddressInfo: vi
      .fn()
      .mockImplementation(() =>
        info === undefined
          ? Promise.reject(new Error('offline'))
          : Promise.resolve(info),
      ),
    readGatewayGovernance: vi.fn(() =>
      rows instanceof Error
        ? Promise.reject(rows)
        : Promise.resolve({
            source: 'dbsync',
            epoch: 20,
            block_height: 1,
            slot: 1,
            updated_at: '2026-02-06T00:00:20Z',
            data: rows,
            next_cursor: null,
          }),
    ),
  });
}

describe('voter current delegation', () => {
  it.each([
    [NEW, 'drep', NEW],
    ['drep_always_abstain', 'always_abstain', null],
    ['drep_always_no_confidence', 'always_no_confidence', null],
    [null, 'none', null],
  ])(
    'returns the authoritative target %s and exactly one current row or none',
    async (target, kind, drepId) => {
      const result = await fixture({
        drep_id: target,
        controlled_amount: '0',
      }).getVoter(stake);
      expect(result.current_delegation).toEqual({
        kind,
        drep_id: drepId,
        source: 'blockfrost',
      });
      expect(result.total_stake).toBe(0);
      expect(result.isDelegated).toBe(target !== null);
      expect(result.delegationHistory.filter((x) => x.is_current)).toHaveLength(
        target ? 1 : 0,
      );
    },
  );

  it('marks only the latest matching certificate when the same DRep was chosen twice', async () => {
    const result = await fixture({
      drep_id: NEW,
      controlled_amount: '1000000',
    }).getVoter(stake);
    expect(
      result.delegationHistory
        .filter((x) => x.is_current)
        .map((x) => x.tx_hash?.[0]),
    ).toEqual(['3']);
    expect(result.total_stake).toBe(1);
  });

  it('does not infer current delegation or balance from history when the provider is down', async () => {
    const result = await fixture(undefined).getVoter(stake);
    expect(result.current_delegation).toEqual({
      kind: 'none',
      drep_id: null,
      source: 'unavailable',
    });
    expect(result.drep_id).toBeNull();
    expect(result.total_stake).toBeNull();
    expect(result.delegationHistory.some((x) => x.is_current)).toBe(false);
  });

  it('retains provider data when the delegation history cannot be read', async () => {
    const result = await fixture(
      { drep_id: NEW, controlled_amount: null },
      new GatewayGovernanceUnavailable('stake', 503),
    ).getVoter(stake);
    expect(result.current_delegation).toMatchObject({
      kind: 'drep',
      source: 'blockfrost',
    });
    expect(result.history_available).toBe(false);
    expect(result.total_stake).toBeNull();
  });

  it.each([null, '', '-1', 'not money'])(
    'does not convert missing or invalid balance %s into zero',
    async (amount) => {
      const result = await fixture({
        drep_id: null,
        controlled_amount: amount,
      }).getVoter(stake);
      expect(result.total_stake).toBeNull();
    },
  );

  it.each([
    [new HttpException('Cardano record not found', 404), 404],
    [new Error('offline'), 503],
  ])(
    'keeps the stake loader status %s instead of a generic 500',
    async (failure, status) => {
      const voter = service({
        getStakeAddressInfo: vi.fn().mockRejectedValue(failure),
        readGatewayGovernance: vi
          .fn()
          .mockRejectedValue(new GatewayGovernanceUnavailable('stake', 404)),
      });
      await expect(voter.getVoter(stake)).rejects.toMatchObject({ status });
    },
  );

  it.each([undefined, null, '', 'not money'])(
    'returns an unknown, not zero, provider DRep balance for %s',
    async (amount) => {
      const result = await service(
        {
          getDRepInfo: vi.fn().mockResolvedValue({ drep_id: 'drep1x', amount }),
          getDRepMetadata: vi.fn().mockResolvedValue(null),
        },
        vi.fn().mockResolvedValue([]),
      ).getVoter('drep1x');
      expect(result.total_stake).toBeNull();
    },
  );

  it('reads a DRep voter from the gateway alone, never the sync tables', async () => {
    const query = vi.fn().mockResolvedValue([{ drep_id: 'drep1x' }]);
    const result = await service(
      {
        getDRepInfo: vi
          .fn()
          .mockResolvedValue({ drep_id: 'drep1x', amount: '2000000' }),
        getDRepMetadata: vi.fn().mockResolvedValue(null),
      },
      query,
    ).getVoter('drep1x');
    expect(result).toMatchObject({ drep_id: 'drep1x', total_stake: 2 });
    expect(query).not.toHaveBeenCalled();
  });
});
