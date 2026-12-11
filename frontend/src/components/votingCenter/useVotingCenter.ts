'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getGovernanceSession,
  type GovernanceSession,
} from '@/auth/governanceSession';
import { responseStatus } from '@/services/requests/votingCenter';

export const governanceSessionKey = ['governance-session'] as const;

/** The Voting Center session for this browser; null when signed out or refused. */
export function useGovernanceSession() {
  return useQuery<GovernanceSession | null>({
    queryKey: governanceSessionKey,
    queryFn: async () => {
      try {
        return await getGovernanceSession();
      } catch (error) {
        const status = responseStatus(error);
        if (status === 401 || status === 403) return null;
        throw error;
      }
    },
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 30_000,
  });
}

export function useSetGovernanceSession() {
  const client = useQueryClient();
  return (session: GovernanceSession | null) => {
    client.setQueryData(governanceSessionKey, session);
    client.removeQueries({ queryKey: ['voting-center'] });
  };
}

/** Every DRep read is keyed by the credential, so another key never sees a cached answer. */
export const votingCenterKey = (credential: string, ...rest: unknown[]) => [
  'voting-center',
  credential,
  ...rest,
];
