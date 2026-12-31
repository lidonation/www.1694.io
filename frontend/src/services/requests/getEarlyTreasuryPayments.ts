import axiosInstance from '../axiosInstance';
import type { EarlyTreasuryPayments } from '@/components/analytics/earlyTreasury.types';

export async function getEarlyTreasuryPayments(signal?: AbortSignal) {
  const response = await axiosInstance.get<EarlyTreasuryPayments>(
    'analytics/treasury-before-governance',
    { signal },
  );
  return response.data;
}
