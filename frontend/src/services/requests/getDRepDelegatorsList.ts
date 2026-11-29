import type { Delegators } from '../../../types/api';
import axiosInstance from '../axiosInstance';

export const getDRepDelegators = async (
  voterId: string,
  page?: number,
  perPage?: number,
  sort?: string,
  order?: string,
): Promise<Delegators> => {
  const response = await axiosInstance.get<Delegators>(
    `dreps/${voterId}/delegators`,
    {
      params: { page, perPage, sort, order },
    },
  );
  return response.data;
};
