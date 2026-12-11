import {
  Address,
  RewardAddress,
} from '@emurgo/cardano-serialization-lib-nodejs';
import { bech32 } from 'bech32';
import { canonicalClaimDrep } from 'src/drep/claim-proof';

export function govtoolStakeIdentity(value: string): string {
  const address = value.startsWith('stake')
    ? Address.from_bech32(value)
    : Address.from_bytes(Buffer.from(value, 'hex'));
  if (!RewardAddress.from_address(address)?.payment_cred().to_keyhash())
    throw new Error('A key stake address is required');
  return address.to_bech32();
}
export function govtoolDrepIdentity(value: string): string {
  if (value.startsWith('drep')) return canonicalClaimDrep(value);
  if (!/^(?:[a-fA-F0-9]{56}|22[a-fA-F0-9]{56})$/.test(value))
    throw new Error('A key DRep is required');
  return canonicalClaimDrep(
    bech32.encode('drep', bech32.toWords(Buffer.from(value, 'hex'))),
  );
}
