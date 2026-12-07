import { HttpException } from '@nestjs/common';
import { bech32 } from 'bech32';
import { describe, expect, it, vi } from 'vitest';
import { GatewayGovernanceUnavailable } from 'src/blockfrost/gateway-governance';
import { drepIdAliasKey } from 'src/governance/drep-stake.util';
import type { ChainCertificate } from './chain-history.types';
import { loadStakeVoter } from './stake-voter';

const credential = (c: string) => c.repeat(56).slice(0, 56);
const drep = (c: string, header = '22') =>
  bech32.encode(
    'drep',
    bech32.toWords(Buffer.from(`${header}${credential(c)}`, 'hex')),
    128,
  );
const certificate = (
  id: string,
  tx: string,
  epoch: number,
): ChainCertificate => ({
  tx_hash: tx.repeat(64).slice(0, 64),
  cert_index: 0,
  slot: String(epoch * 100),
  epoch,
  timestamp: new Date(Date.UTC(2026, 0, epoch)).toISOString(),
  event_type: 'delegation',
  drep_id: id,
  chain_id: drepIdAliasKey(id).startsWith('hex:')
    ? drepIdAliasKey(id).slice(4)
    : null,
});

function load(
  info: unknown,
  certificates: ChainCertificate[] | Error = [],
  names: Record<string, string> = {},
) {
  const chain = {
    getStakeAddressInfo: vi.fn(() =>
      info instanceof Error ? Promise.reject(info) : Promise.resolve(info),
    ),
  };
  const dreps = {
    names: vi.fn((ids: string[]) =>
      Promise.resolve(new Map(ids.map((id) => [id, names[id] ?? null]))),
    ),
  };
  return loadStakeVoter(
    'stake_test1example',
    chain as never,
    dreps,
    certificates instanceof Error
      ? Promise.reject(certificates)
      : Promise.resolve(certificates),
  );
}

describe('voter page data states', () => {
  it('returns 404 only for an unknown provider record without chain history', async () => {
    await expect(load(new HttpException('missing', 404))).rejects.toMatchObject(
      { status: 404 },
    );
    const historical = await load(new HttpException('missing', 404), [
      certificate(drep('a'), '1', 1),
    ]);
    expect(historical.history_available).toBe(true);
    expect(historical.current_delegation.source).toBe('unavailable');
  });

  it('does not call an outage with no evidence an empty voter or not found', async () => {
    await expect(load(new Error('offline'))).rejects.toMatchObject({
      status: 503,
    });
    await expect(
      load(
        new HttpException('missing', 404),
        new GatewayGovernanceUnavailable('stake', 503),
      ),
    ).rejects.toMatchObject({ status: 503 });
  });

  it('preserves live data but labels failed history unavailable', async () => {
    const value = await load(
      { drep_id: null, controlled_amount: '0' },
      new GatewayGovernanceUnavailable('stake', 503),
    );
    expect(value.total_stake).toBe(0);
    expect(value.history_available).toBe(false);
    expect(value.delegationHistory).toEqual([]);
  });

  it('keeps a known never-delegated zero distinct from unavailable', async () => {
    const value = await load({ drep_id: null, controlled_amount: '0' });
    expect(value.history_available).toBe(true);
    expect(value.current_delegation).toEqual({
      kind: 'none',
      drep_id: null,
      source: 'blockfrost',
    });
  });

  it('lists gateway certificates newest first with names, script flags and one current row', async () => {
    const script = drep('d', '23');
    const value = await load(
      { drep_id: drep('a'), controlled_amount: '5000000' },
      [
        certificate(drep('a'), '1', 1),
        certificate(script, '2', 2),
        certificate(drep('a'), '3', 3),
      ],
      { [drep('a')]: 'Alice' },
    );
    expect(value.total_stake).toBe(5);
    expect(
      value.delegationHistory.map((row) => [
        row.tx_hash?.[0],
        row.drep_name,
        row.has_script,
        row.delegation_epoch,
        row.is_current,
      ]),
    ).toEqual([
      ['3', 'Alice', false, 3, true],
      ['2', undefined, true, 2, false],
      ['1', 'Alice', false, 1, false],
    ]);
    expect(value.delegationHistory[0]).toMatchObject({
      event_id: `${'3'.repeat(64)}:0`,
      timestamp: '2026-01-03T00:00:00.000Z',
      amount: null,
    });
  });

  it('matches a provider CIP-105 ID to the CIP-129 certificate', async () => {
    const legacy = bech32.encode(
      'drep',
      bech32.toWords(Buffer.from(credential('a'), 'hex')),
      128,
    );
    const value = await load({ drep_id: legacy, controlled_amount: '0' }, [
      certificate(drep('a'), '1', 1),
    ]);
    expect(value.delegationHistory).toHaveLength(1);
    expect(value.delegationHistory[0].is_current).toBe(true);
  });

  it('adds the current target without inventing a date when no certificate matches', async () => {
    const value = await load({ drep_id: drep('e'), controlled_amount: '0' }, [
      certificate(drep('a'), '1', 1),
    ]);
    expect(value.delegationHistory[0]).toMatchObject({
      drep_id: drep('e'),
      is_current: true,
    });
    expect(value.delegationHistory[0].timestamp).toBeUndefined();
  });

  it('never reads the app database', async () => {
    await expect(
      loadStakeVoter(
        'stake_test1example',
        {
          getStakeAddressInfo: () => Promise.resolve({ drep_id: null }),
        } as never,
        { names: () => Promise.resolve(new Map()) },
        Promise.resolve([]),
      ),
    ).resolves.toMatchObject({ isDelegated: false });
  });
});
