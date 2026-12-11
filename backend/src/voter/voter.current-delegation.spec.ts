import { describe, expect, it, vi } from 'vitest';
import { VoterService } from './voter.service';
import { stakeAddressBech32 } from './stake-address';
import { drepCredential } from '../../test/helpers/pinned-directory';

// Preview owner wallet: CIP-30 hex and its bech32 form.
const HEX = 'e019f4a4585dd5b740a295a7e63ce58547f4d67c97418da6f92ed9b5c0';
const BECH32 =
  'stake_test1uqvlffzcth2mws9zjkn7v089s4rlf4nujaqcmfhe9mvmtsqp49ytr';

const OURS = drepCredential('c'.repeat(56));

function service(
  account: unknown,
  detail: unknown = {
    drep_id: OURS,
    hex: `22${'c'.repeat(56)}`,
    amount: '3000000',
    active: true,
    retired: false,
    has_script: false,
  },
) {
  const query = vi.fn();
  const getStakeAddressInfo = vi
    .fn()
    .mockImplementation(() =>
      account instanceof Error
        ? Promise.reject(account)
        : Promise.resolve(account),
    );
  const readGatewayDrepProfile = vi.fn((_id: string, resource: string) =>
    resource === 'detail'
      ? detail instanceof Error
        ? Promise.reject(detail)
        : Promise.resolve(detail)
      : Promise.reject(
          Object.assign(new Error('404'), { response: { status: 404 } }),
        ),
  );
  return {
    query,
    getStakeAddressInfo,
    voter: new VoterService(
      { query } as never,
      { getStakeAddressInfo, readGatewayDrepProfile } as never,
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
  it('looks a hex wallet key up as bech32 and reads the target and its power from the chain', async () => {
    const s = service({ drep_id: OURS });
    expect(await s.voter.getAdaHolderCurrentDelegation(HEX)).toEqual({
      drep_view: OURS,
      drep_raw: OURS,
      voting_power: '3.000000',
      has_script: false,
      stake_address_id: BECH32,
    });
    expect(s.getStakeAddressInfo).toHaveBeenCalledWith(BECH32);
    expect(s.query).not.toHaveBeenCalled();
  });

  it('reports no delegation when the chain says none', async () => {
    expect(
      await service({ drep_id: null }).voter.getAdaHolderCurrentDelegation(HEX),
    ).toBeNull();
  });

  it('answers 503 when the chain cannot say, never an indexed guess', async () => {
    await expect(
      service(new Error('offline')).voter.getAdaHolderCurrentDelegation(HEX),
    ).rejects.toMatchObject({ status: 503 });
  });

  it('keeps the delegation when the DRep detail cannot be read, without a power figure', async () => {
    const s = service({ drep_id: OURS }, new Error('gateway down'));
    expect(await s.voter.getAdaHolderCurrentDelegation(HEX)).toMatchObject({
      drep_view: OURS,
      voting_power: null,
    });
  });
});
