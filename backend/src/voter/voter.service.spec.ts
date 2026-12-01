import { describe, expect, it, vi } from 'vitest';
import { bech32 } from 'bech32';
import { HttpException } from '@nestjs/common';
import { VoterService } from './voter.service';

const stake = 'stake_test1voter';
const history = [
  { drep_id: 'new', tx_hash: 'tx3', delegation_epoch: 12 },
  { drep_id: 'old', tx_hash: 'tx2', delegation_epoch: 11 },
  { drep_id: 'new', tx_hash: 'tx1', delegation_epoch: 10 },
];
function fixture(
  info: unknown,
  snapshot: unknown[] = [],
  rows = history,
  dbFails = false,
) {
  const query = vi.fn((sql: string) => {
    if (dbFails) return Promise.reject(new Error('db unavailable'));
    return Promise.resolve(
      sql.includes('FROM drep_timeline_event') ? rows : snapshot,
    );
  });
  const chain = {
    getStakeAddressInfo: vi
      .fn()
      .mockImplementation(() =>
        info === undefined
          ? Promise.reject(new Error('offline'))
          : Promise.resolve(info),
      ),
  };
  return new VoterService(
    { query } as never,
    chain as never,
    { load: vi.fn().mockResolvedValue(null) } as never,
    { load: vi.fn() } as never,
  );
}

describe('voter current delegation', () => {
  it.each([
    ['new', 'drep', 'new'],
    ['drep_always_abstain', 'always_abstain', null],
    ['drep_always_no_confidence', 'always_no_confidence', null],
    [null, 'none', null],
  ])(
    'returns the authoritative target %s and exactly one current row or none',
    async (target, kind, id) => {
      const service = fixture({ drep_id: target, controlled_amount: '0' }, [
        { drep_id: 'old', amount_lovelace: '99' },
      ]);
      const result = await service.getVoter(stake);
      expect(result.current_delegation).toEqual({
        kind,
        drep_id: id,
        source: 'blockfrost',
      });
      expect(result.total_stake).toBe(0);
      expect(result.isDelegated).toBe(target !== null);
      expect(result.delegationHistory.filter((x) => x.is_current)).toHaveLength(
        target ? 1 : 0,
      );
      expect(
        result.delegationHistory.every(
          (x) => typeof x.is_current === 'boolean',
        ),
      ).toBe(true);
    },
  );
  it('marks only the latest matching event when the same DRep was chosen twice', async () => {
    const result = await fixture({
      drep_id: 'new',
      controlled_amount: '1000000',
    }).getVoter(stake);
    expect(
      result.delegationHistory
        .filter((x) => x.is_current)
        .map((x) => x.tx_hash),
    ).toEqual(['tx3']);
    expect(result.total_stake).toBe(1);
  });
  it('uses a snapshot with explicit provenance when the provider is down', async () => {
    const result = await fixture(undefined, [
      { drep_id: 'old', amount_lovelace: '0' },
    ]).getVoter(stake);
    expect(result.current_delegation).toEqual({
      kind: 'drep',
      drep_id: 'old',
      source: 'local_snapshot',
    });
    expect(result.total_stake).toBe(0);
  });
  it('does not infer current delegation or balance from history', async () => {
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
  it('retains provider data when the local database fails', async () => {
    const result = await fixture(
      { drep_id: 'new', controlled_amount: null },
      [],
      [],
      true,
    ).getVoter(stake);
    expect(result.current_delegation).toMatchObject({
      kind: 'drep',
      source: 'blockfrost',
    });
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
  it('matches a provider CIP-129 ID to the legacy alias already in history', async () => {
    const credential = 'ab'.repeat(28);
    const encode = (hex: string) =>
      bech32.encode('drep', bech32.toWords(Buffer.from(hex, 'hex')), 128);
    const legacy = encode(credential);
    const cip129 = encode('22' + credential);
    const result = await fixture(
      { drep_id: cip129, controlled_amount: '0' },
      [],
      [
        { drep_id: legacy, chain_id: credential, tx_hash: 'tx2' },
        { drep_id: 'old', chain_id: 'cd'.repeat(28), tx_hash: 'tx1' },
      ] as never,
    ).getVoter(stake);
    expect(
      result.delegationHistory.map((x) => [x.tx_hash, x.is_current]),
    ).toEqual([
      ['tx2', true],
      ['tx1', false],
    ]);
    expect(result.current_delegation).toEqual({
      kind: 'drep',
      drep_id: cip129,
      source: 'blockfrost',
    });
  });
  it.each([
    [new HttpException('Cardano record not found', 404), 404],
    [new Error('offline'), 503],
  ])(
    'keeps the stake loader status %s instead of a generic 500',
    async (failure, status) => {
      const query = vi.fn().mockResolvedValue([]);
      const chain = { getStakeAddressInfo: vi.fn().mockRejectedValue(failure) };
      const service = new VoterService(
        { query } as never,
        chain as never,
        { load: vi.fn().mockResolvedValue(null) } as never,
        { load: vi.fn() } as never,
      );
      await expect(service.getVoter(stake)).rejects.toMatchObject({ status });
    },
  );
  it.each([undefined, null, '', 'not money'])(
    'returns an unknown, not zero, provider DRep balance for %s',
    async (amount) => {
      const query = vi.fn().mockResolvedValue([]);
      const chain = {
        getDRepInfo: vi.fn().mockResolvedValue({ drep_id: 'drep1x', amount }),
        getDRepMetadata: vi.fn().mockResolvedValue(null),
      };
      const result = await new VoterService(
        { query } as never,
        chain as never,
        { load: vi.fn().mockResolvedValue(null) } as never,
        { load: vi.fn() } as never,
      ).getVoter('drep1x');
      expect(result.total_stake).toBeNull();
    },
  );
});
