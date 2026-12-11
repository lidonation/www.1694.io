'use client';
import { useWallet } from '@/context/globalContext';
import { AuthMethod } from '../../types/auth';
import { ClaimProof, getClaimChallenge } from '@/services/requests/claimProof';
import { verifyWitnessSet } from '@/services/requests/verifyWitnessSet';

/**
 * Signs a one-time server challenge with the DRep key (CIP-8), so the claim
 * can be checked on the server. A hot wallet signs in place unless `offline`
 * asks for the file route (the DRep key lives elsewhere); CardanoSigner
 * sessions always use the file route.
 */
export function useClaimProof() {
  const { activeWallet, wallet, signMessage } = useWallet();
  return async (drepId: string, offline = false): Promise<ClaimProof> => {
    const challenge = await getClaimChallenge(drepId);
    const inWallet = activeWallet === AuthMethod.HOT_WALLET && !offline;
    const signed = await signMessage(
      challenge.message,
      wallet.dRepId,
      inWallet,
      !inWallet,
      [{ type: 'drep', value: challenge.drepId }],
    );
    if (!signed?.key || !signed?.signature)
      throw new Error('No claim signature returned');
    const proof: ClaimProof = {
      challengeId: challenge.challengeId,
      kind: 'message',
      key: signed.key,
      signature: signed.signature,
    };
    const result = await verifyWitnessSet({ drepId: challenge.drepId, proof });
    if (!result.publicKeyMatch)
      throw new Error(
        'The signature does not match the DRep you are trying to claim',
      );
    return proof;
  };
}
