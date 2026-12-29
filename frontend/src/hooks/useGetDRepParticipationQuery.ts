'use client';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { useQuery } from '@tanstack/react-query';
import { drepLookupId } from '@/lib/drepLookupId';
import { getDRepParticipation } from '@/services/requests/getDRepParticipation';
import { DRepParticipation } from '../../types/api';

export const drepParticipationQuery = (voterId: string) => ({
  queryKey: [QUERY_KEYS.getDRepParticipationKey, voterId],
  queryFn: async (): Promise<DRepParticipation> =>
    getDRepParticipation(drepLookupId(voterId)),
});

export const useGetDRepParticipationQuery = (voterId: string) => {
  const { data, isLoading, error } = useQuery({
    ...drepParticipationQuery(voterId),
    enabled: !!voterId,
    refetchOnWindowFocus: false,
  });

  return {
    participationData: data,
    isParticipationDataLoading: isLoading,
    participationDataError: error,
  };
};
