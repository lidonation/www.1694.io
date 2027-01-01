import axiosInstance from '../axiosInstance';
import type { CatalystTransfers } from '@/components/analytics/earlyTreasury.types';

export async function getCatalystTransfers(signal?: AbortSignal) {
  const response = await axiosInstance.get<CatalystTransfers>(
    'analytics/treasury-before-governance/catalyst-transfers',
    { signal },
  );
  return response.data;
}
