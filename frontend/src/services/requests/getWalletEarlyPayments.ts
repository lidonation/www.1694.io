import axiosInstance from '../axiosInstance';
import type { WalletEarlyPayments } from '@/components/analytics/earlyTreasury.types';

export async function getWalletEarlyPayments(
  address: string,
  signal?: AbortSignal,
) {
  const response = await axiosInstance.get<WalletEarlyPayments>(
    `voters/${address}/payments-before-governance`,
    { signal },
  );
  return response.data;
}
