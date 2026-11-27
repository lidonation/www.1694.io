'use client';
import { useWallet } from '@/context/globalContext';
import { AuthMethod } from '../../types/auth';
import { ClaimProof, getClaimChallenge } from '@/services/requests/claimProof';
import { verifyWitnessSet } from '@/services/requests/verifyWitnessSet';

export function useClaimProof() {
  const { activeWallet, wallet, signMessage, loginHardwareWalletTransaction } =
    useWallet();
  return async (
    drepId: string,
    transactionOnly = false,
  ): Promise<ClaimProof> => {
    const challenge = await getClaimChallenge(drepId);
    let proof: ClaimProof;
    if (activeWallet === AuthMethod.HOT_WALLET && !transactionOnly) {
      const signed = await signMessage(
        challenge.message,
        wallet.dRepId,
        true,
        false,
      );
      proof = {
        challengeId: challenge.challengeId,
        kind: 'message',
        key: signed.key,
        signature: signed.signature,
      };
    } else {
      const signed = await loginHardwareWalletTransaction({
        disableSigning: true,
        disableDownload: false,
        autoLogin: false,
        claimAuxiliaryData: challenge.auxiliaryData,
        claimDrepId: challenge.drepId,
      });
      if (!signed?.body || !signed?.vkey || !signed?.signature)
        throw new Error('No claim signature returned');
      proof = {
        challengeId: challenge.challengeId,
        kind: 'transaction',
        key: signed.vkey,
        signature: signed.signature,
        body: signed.body,
      };
    }
    const result = await verifyWitnessSet({ drepId: challenge.drepId, proof });
    if (!result.publicKeyMatch)
      throw new Error(
        'The signature does not match the drep you are trying to claim',
      );
    return proof;
  };
}
