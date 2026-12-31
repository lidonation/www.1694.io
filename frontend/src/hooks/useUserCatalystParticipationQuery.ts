'use client';
import { useQuery, UseQueryResult } from '@tanstack/react-query';
import axiosInstance from '@/services/axiosInstance';
import { CxProposalsMetrics } from '../../types/api';

export const catalystParticipationQuery = (govToolUserName: string) => ({
  queryKey: ['userParticipation', govToolUserName],
  queryFn: async () => {
    if (!govToolUserName) return null;
    const res = await axiosInstance.get(
      `/metrics/catalyst-proposals/${govToolUserName}`,
    );
    return { ...res.data } as CxProposalsMetrics;
  },
});

export const useUserParticipationQuery = (
  govToolUserName: string,
): UseQueryResult<CxProposalsMetrics> => {
  return useQuery<CxProposalsMetrics>({
    ...catalystParticipationQuery(govToolUserName),
    enabled: !!govToolUserName,
    refetchOnWindowFocus: false,
  });
};
