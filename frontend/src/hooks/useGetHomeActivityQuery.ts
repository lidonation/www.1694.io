'use client';

import { useQuery } from '@tanstack/react-query';
import { getHomeActivity } from '@/services/requests/getHomeActivity';
import {
  HOME_ACTIVITY_LIMIT,
  HOME_DELEGATION_MIN_ADA,
} from '../../types/activity';

export function useGetHomeActivityQuery() {
  return useQuery({
    queryKey: ['home-activity', HOME_ACTIVITY_LIMIT, HOME_DELEGATION_MIN_ADA],
    queryFn: getHomeActivity,
    staleTime: 15_000,
    refetchOnWindowFocus: false,
  });
}
