import type { Delegators } from '../../../types/api';
import type { DelegatorOrder } from '@/lib/delegators';
import axiosInstance from '../axiosInstance';

export const getDRepDelegators = async (
  voterId: string,
  params: { order: DelegatorOrder; after?: string },
): Promise<Delegators> => {
  const response = await axiosInstance.get<Delegators>(
    `dreps/${voterId}/delegators`,
    { params },
  );
  return response.data;
};
