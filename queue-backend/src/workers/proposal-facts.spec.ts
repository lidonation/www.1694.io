import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { decodeWithdrawals } from './proposal-facts';

export function rewardAddress(script: boolean, network: number, byte = 'ab') {
  const hash = byte.repeat(28);
  return C.RewardAddress.new(
    network,
    script
      ? C.Credential.from_scripthash(C.ScriptHash.from_hex(hash))
      : C.Credential.from_keyhash(C.Ed25519KeyHash.from_hex(hash)),
  )
    .to_address()
    .to_bech32();
}

describe('withdrawal facts', () => {
  it.each([0, 1])(
    'decodes credential type independently of network %i',
    (network) => {
      const rows = decodeWithdrawals([
        {
          stake_address: rewardAddress(false, network),
          amount: '12345678901234567',
        },
        { stake_address: rewardAddress(true, network), amount: '2' },
      ]);
      expect(rows.rows.map((r) => r.isScript)).toEqual([false, true]);
      expect(rows.total).toBe('12345678901234569');
    },
  );
  it('distinguishes a known empty withdrawal set from unknown', () => {
    expect(decodeWithdrawals([])).toEqual({ rows: [], total: '0' });
  });
  it.each(['-1', '1.1', '9007199254740993x', '9223372036854775808', 123])(
    'rejects invalid lovelace %s',
    (amount) => {
      expect(() =>
        decodeWithdrawals([{ stake_address: rewardAddress(false, 0), amount }]),
      ).toThrow();
    },
  );
  it('rejects invalid, non-reward and duplicate addresses', () => {
    expect(() =>
      decodeWithdrawals([{ stake_address: 'stake_test1bad', amount: '1' }]),
    ).toThrow();
    const address = C.EnterpriseAddress.new(
      0,
      C.Credential.from_keyhash(C.Ed25519KeyHash.from_hex('ab'.repeat(28))),
    )
      .to_address()
      .to_bech32();
    expect(() =>
      decodeWithdrawals([{ stake_address: address, amount: '1' }]),
    ).toThrow();
    const row = { stake_address: rewardAddress(false, 0), amount: '1' };
    expect(() => decodeWithdrawals([row, row])).toThrow();
  });
  it('rejects an overflowing total without losing precision', () => {
    expect(() =>
      decodeWithdrawals([
        {
          stake_address: rewardAddress(false, 0),
          amount: '9223372036854775807',
        },
        { stake_address: rewardAddress(true, 0), amount: '1' },
      ]),
    ).toThrow();
  });
});

describe('shared facts schema parity', () => {
  it.each([
    'entities/governance/proposal-withdrawal.entity.ts',
    'entities/governance/governance-epoch.entity.ts',
    'migrations/1796161000000-GovernanceActionFacts.ts',
    'migrations/1796161000001-GovernanceActionSorts.ts',
  ])('mirrors %s in both services', (file) => {
    expect(readFileSync(resolve(__dirname, '../', file), 'utf8')).toBe(
      readFileSync(resolve(__dirname, '../../../backend/src', file), 'utf8'),
    );
  });
});
