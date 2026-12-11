import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { verifyCoseSign1, verifyGovtoolProof } from '../../auth/govtool-proof';
import type { SignerIdentity, TeamProof } from './team-membership.contract';

export function teamStakeAddress(value: string, networkId: number) {
  const address = C.Address.from_bech32(value);
  if (
    address.network_id() !== networkId ||
    !C.RewardAddress.from_address(address)?.payment_cred().to_keyhash()
  )
    throw new Error('Expected a key stake address on this network');
  return address.to_bech32();
}

export function resolveSignerIdentifier(
  input: SignerIdentity,
  networkId: number,
) {
  if (input.kind === 'drep') {
    const drep = C.DRep.from_bech32(input.identifier);
    const hash = drep.to_key_hash()?.to_hex();
    if (!hash) throw new Error('Expected a key DRep');
    return { identifier: drep.to_bech32(false), hash };
  }
  const address = C.Address.from_bech32(input.identifier);
  if (address.network_id() !== networkId) throw new Error('Wrong network');
  const credential =
    input.kind === 'stake'
      ? C.RewardAddress.from_address(address)?.payment_cred()
      : (
          C.BaseAddress.from_address(address) ??
          C.EnterpriseAddress.from_address(address) ??
          C.PointerAddress.from_address(address)
        )?.payment_cred();
  const hash = credential?.to_keyhash()?.to_hex();
  if (!hash) throw new Error('Expected a key address');
  return { identifier: address.to_bech32(), hash };
}

export async function verifyTeamSignerProof(
  input: SignerIdentity,
  proof: Pick<TeamProof, 'key' | 'signature'>,
  message: string,
  networkId: number,
) {
  const { identifier, hash } = resolveSignerIdentifier(input, networkId);
  if (input.kind === 'payment')
    await verifyCoseSign1({
      ...proof,
      message,
      keyHash: hash,
      addresses: [Buffer.from(C.Address.from_bech32(identifier).to_bytes())],
    });
  else await verifyGovtoolProof({ identifier, ...proof, message, networkId });
  return hash;
}
