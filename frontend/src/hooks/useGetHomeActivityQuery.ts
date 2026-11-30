'use client';

import { useQuery } from '@tanstack/react-query';
import { getHomeActivity } from '@/services/requests/getHomeActivity';
import { homeActivityQueryKey } from '../../types/activity';

export function useGetHomeActivityQuery() {
  return useQuery({
    queryKey: homeActivityQueryKey,
    queryFn: getHomeActivity,
    staleTime: 15_000,
    refetchOnWindowFocus: false,
  });
}
