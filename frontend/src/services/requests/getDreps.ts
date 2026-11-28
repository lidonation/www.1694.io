import { directoryResponse } from '@/lib/directoryResponse';
import type { DirectoryFilterState } from '@/lib/directory';
import { dRepPhraseProcessor } from '@/lib/utils';
import axiosInstance from '../axiosInstance';

export const getDReps = async (
  s?: string,
  page?: number,
  sort?: string,
  order?: string,
  onChainStatus?: string,
  campaignStatus?: string,
  includeRetired?: string,
  type?: string,
) => {
  const response = await axiosInstance.get(`/dreps`, {
    params: {
      s,
      page,
      sort,
      order,
      onChainStatus,
      campaignStatus,
      includeRetired,
      type,
    },
  });

  directoryResponse.parse(response.data);
  return response.data;
};

// One row is the smallest page the list endpoint serves; only its total is read.
export const getDRepsTotal = async ({
  query,
  ...filters
}: { query: string } & DirectoryFilterState) => {
  const response = await axiosInstance.get(`/dreps`, {
    params: { s: dRepPhraseProcessor(query), perPage: 1, ...filters },
  });
  const total = response.data?.totalItems;
  if (!Number.isSafeInteger(total) || total < 0) {
    throw new Error('The DRep list returned no total');
  }
  return total as number;
};
