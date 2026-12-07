import { describe, expect, it, vi } from 'vitest';
import { VoterService } from './voter.service';
import { stakeAddressBech32 } from './stake-address';

// Preview owner wallet: CIP-30 hex and its bech32 form.
const HEX = 'e019f4a4585dd5b740a295a7e63ce58547f4d67c97418da6f92ed9b5c0';
const BECH32 =
  'stake_test1uqvlffzcth2mws9zjkn7v089s4rlf4nujaqcmfhe9mvmtsqp49ytr';

function service(chain: unknown, rows: unknown[] = []) {
  const query = vi.fn().mockResolvedValue(rows);
  const getStakeAddressInfo = vi
    .fn()
    .mockImplementation(() =>
      chain instanceof Error ? Promise.reject(chain) : Promise.resolve(chain),
    );
  return {
    query,
    getStakeAddressInfo,
    voter: new VoterService(
      { query } as never,
      { getStakeAddressInfo } as never,
      {} as never,
      {} as never,
      {} as never,
    ),
  };
}

describe('stakeAddressBech32', () => {
  it('converts a CIP-30 hex reward address and keeps bech32', () => {
    expect(stakeAddressBech32(HEX)).toBe(BECH32);
    expect(stakeAddressBech32(BECH32)).toBe(BECH32);
    expect(stakeAddressBech32('')).toBeNull();
  });
});

describe('ada holder current delegation', () => {
  it('looks a hex wallet key up as bech32 and trusts the chain target', async () => {
    const s = service({ drep_id: 'drep1ours' }, [
      { drep_id: 'drep1stale', voting_power_ada: '9', has_script: false },
    ]);
    const result = await s.voter.getAdaHolderCurrentDelegation(HEX);
    expect(s.getStakeAddressInfo).toHaveBeenCalledWith(BECH32);
    expect(s.query.mock.calls[0][1]).toEqual([BECH32]);
    expect(result).toMatchObject({
      drep_view: 'drep1ours',
      voting_power: null,
      stake_address_id: BECH32,
    });
  });

  it('keeps index figures when the chain agrees', async () => {
    const s = service({ drep_id: 'drep1ours' }, [
      { drep_id: 'drep1ours', voting_power_ada: '21.5', has_script: false },
    ]);
    const result = await s.voter.getAdaHolderCurrentDelegation(BECH32);
    expect(result).toMatchObject({
      drep_view: 'drep1ours',
      voting_power: '21.5',
    });
  });

  it('reports no delegation when the chain says none, even if indexed', async () => {
    const s = service({ drep_id: null }, [{ drep_id: 'drep1stale' }]);
    expect(await s.voter.getAdaHolderCurrentDelegation(HEX)).toBeNull();
  });

  it('falls back to the index when the provider is unavailable', async () => {
    const s = service(new Error('offline'), [
      { drep_id: 'drep1indexed', voting_power_ada: '3', has_script: true },
    ]);
    expect(await s.voter.getAdaHolderCurrentDelegation(HEX)).toMatchObject({
      drep_view: 'drep1indexed',
      voting_power: '3',
      has_script: true,
    });
  });
});
