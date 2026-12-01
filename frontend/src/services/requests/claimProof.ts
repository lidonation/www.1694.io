import axiosInstance from '../axiosInstance';

export interface ClaimProof {
  challengeId: string;
  kind: 'transaction' | 'message';
  key: string;
  signature: string;
  body?: string;
}
/** Body of POST /dreps/new; the session supplies the claimant. */
export interface ClaimDrepRequest {
  drep_bech32: string;
  claimProof: ClaimProof;
}
export interface ClaimChallenge {
  challengeId: string;
  drepId: string;
  message: string;
  auxiliaryData: string;
  expiresAt: string;
}
export async function getClaimChallenge(
  drepId: string,
): Promise<ClaimChallenge> {
  const { data } = await axiosInstance.post('dreps/claim-challenge', {
    drepId,
  });
  return data;
}
