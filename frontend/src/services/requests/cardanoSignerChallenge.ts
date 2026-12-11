import type { CardanoSignerChallenge } from '../../../types/auth';
import axiosInstance from '../axiosInstance';
export async function cardanoSignerChallenge(
  stakeAddress: string,
  signal?: AbortSignal,
): Promise<CardanoSignerChallenge> {
  const response = await axiosInstance.post(
    '/auth/cardano-signer/challenge',
    { stakeAddress },
    { signal },
  );
  return response.data;
}
