import type { CardanoSignerChallenge } from '../../../types/auth';
import axiosInstance from '../axiosInstance';

export async function requestBrowserWalletChallenge(
  stakeAddress: string,
  signal?: AbortSignal,
): Promise<CardanoSignerChallenge> {
  const { data } = await axiosInstance.post<CardanoSignerChallenge>(
    '/auth/browser-wallet/challenge',
    { stakeAddress },
    { signal },
  );
  return data;
}
