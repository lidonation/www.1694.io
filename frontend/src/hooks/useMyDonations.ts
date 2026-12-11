'use client';

import { useQuery } from '@tanstack/react-query';
import { sessionGeneration } from '@/auth/sessionState';
import { useAuth } from '@/context/authContext';
import {
  donorNamesQueryKey,
  getMyDonations,
} from '@/services/requests/donorNames';

export const myDonationsKey = (stake: string, generation: number | null) =>
  [...donorNamesQueryKey, 'mine', stake, generation] as const;

export function useMyDonations() {
  const { isAuthenticated, accountInfo } = useAuth();
  const stake = isAuthenticated ? (accountInfo?.stakeKeyBech32 ?? '') : '';
  const generation = stake ? sessionGeneration() : null;
  const queryKey = myDonationsKey(stake, generation);
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => getMyDonations(signal),
    enabled: Boolean(stake),
    staleTime: Infinity,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  return { query, queryKey, stake, generation };
}
