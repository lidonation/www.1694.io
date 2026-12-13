import { drepKeyHash, drepKeyHashToBech32 } from '@/lib/cardano/address';
import { getDRepRegStatus } from '@/services/requests/getDRepRegStatus';
import { getSessionClaimedProfiles } from '@/services/requests/getSessionClaimedProfiles';

const LOOKUP_TIMEOUT_MS = 2_000;

/** A linked profile supplies a candidate, never a verified voting role. */
export async function findSignerDrep(stakeAddress: string) {
  try {
    const profiles = await getSessionClaimedProfiles(LOOKUP_TIMEOUT_MS);
    const hashes = new Set(
      profiles
        .filter((profile) => profile.voterStakeKey === stakeAddress)
        .map((profile) => drepKeyHash(profile.claimedDRepBech32))
        .filter((hash) => hash !== undefined),
    );
    if (hashes.size !== 1) return;
    const [hash] = hashes;
    const id = drepKeyHashToBech32(hash);
    const registration = await getDRepRegStatus(id, LOOKUP_TIMEOUT_MS);
    if (registration?.registered !== true || registration.retired === true)
      return;
    return { isDRep: true, dRepId: hash, dRepIdBech32: id, dRepKeyHash: hash };
  } catch {
    // The verified stake session does not depend on profile or gateway availability.
    return undefined;
  }
}
