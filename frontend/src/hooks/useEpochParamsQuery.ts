'use client';
import { useQuery } from '@tanstack/react-query';
import getEpochParams from '@/services/requests/getEpochParams';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { EpochParams } from '@/lib/governanceThresholds';

import { CONFIGURED_NETWORK } from '@/constants/urls';
import { analyticsCalendar } from '@/lib/analyticsEpochs';

export const useEpochParamsQuery = () => {
  const { data, isLoading } = useQuery<EpochParams>({
    queryKey: [QUERY_KEYS.getEpochParamsKey],
    queryFn: getEpochParams,
    staleTime: analyticsCalendar[CONFIGURED_NETWORK].length,
    refetchOnWindowFocus: false,
  });

  return { epochParams: data ?? null, isEpochParamsLoading: isLoading };
};
