'use client';
import { convertDrepPhraseToCIP105 } from '@/lib';
import { useClaimProof } from '@/hooks/useClaimProof';
import { usePostNewDrepMutation } from '@/hooks/usePostNewDRepMutation';

/** Proves the DRep key on a fresh challenge, then claims its profile for the session. */
export function useClaimProfile() {
  const getClaimProof = useClaimProof();
  const { mutateAsync } = usePostNewDrepMutation();
  return async (drepId: string, offline = false) => {
    const drep_bech32 = convertDrepPhraseToCIP105(drepId);
    const claimProof = await getClaimProof(drep_bech32, offline);
    return mutateAsync({ claim: { drep_bech32, claimProof } });
  };
}
