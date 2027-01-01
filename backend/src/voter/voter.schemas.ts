import { bech32 } from 'bech32';
import { z } from 'zod';
import { pageNumber, pageSize, routeId } from 'src/common/validation';
import { isVotingOption } from 'src/governance/drep-stake.util';
import { stakeAddressBech32 } from './stake-address';

/** `:voterIdentity` (stake key, raw address hex or DRep id) / `:stakeKey`. */
export const voterIdentityParam = routeId;

function decodeBech32(value: string) {
  try {
    const { prefix, words } = bech32.decode(value, 128);
    if (bech32.encode(prefix, words, 128) !== value) return null;
    return { prefix, bytes: bech32.fromWords(words) };
  } catch {
    return null;
  }
}

type Decoded = NonNullable<ReturnType<typeof decodeBech32>>;

function isStakeAddress({ prefix, bytes }: Decoded): boolean {
  const mainnet = process.env.CARDANO_NETWORK === 'mainnet';
  return (
    prefix === (mainnet ? 'stake' : 'stake_test') &&
    bytes.length === 29 &&
    (bytes[0] & 0xef) === (mainnet ? 0xe1 : 0xe0)
  );
}

/** The gateway reads CIP-129 IDs and the older `drep1` and `drep_script1`, not `drep_vkh1`. */
function isDRepId({ prefix, bytes }: Decoded): boolean {
  if (prefix === 'drep_script') return bytes.length === 28;
  return (
    prefix === 'drep' &&
    (bytes.length === 28 ||
      (bytes.length === 29 && (bytes[0] === 0x22 || bytes[0] === 0x23)))
  );
}

/** A DRep ID the gateway knows, or a stake address of this network. */
function isVoterIdentity(value: string): boolean {
  if (isVotingOption(value)) return true;
  const decoded = decodeBech32(value);
  return decoded !== null && (isStakeAddress(decoded) || isDRepId(decoded));
}

/**
 * `:voterIdentity` of GET /voters/:voterIdentity. A mistyped ID stops here
 * with 400, so what the gateway fails to answer is only ever unknown or down.
 */
export const voterRecordParam = routeId
  .transform((value) => stakeAddressBech32(value))
  .refine(
    isVoterIdentity,
    'Expected a DRep ID or a stake address of this Cardano network',
  );

/** A stake address of this network, in bech32 or as the hex a wallet reports. */
export const stakeAddressParam = routeId
  .transform((value) => stakeAddressBech32(value))
  .refine((value) => {
    const decoded = decodeBech32(value);
    return decoded !== null && isStakeAddress(decoded);
  }, 'Expected a stake address of this Cardano network');

/** Query of GET /voters/:voterIdentity/governance-actions. */
export const voterGovActionsQuerySchema = z.object({
  page: pageNumber(1),
  perPage: pageSize(6),
  drep: z.string().trim().min(1).max(512).optional(),
});
export type VoterGovActionsQuery = z.output<typeof voterGovActionsQuerySchema>;
