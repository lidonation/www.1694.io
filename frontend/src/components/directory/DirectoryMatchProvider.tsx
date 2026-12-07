'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useGovernanceSession } from '@/components/votingCenter/useVotingCenter';
import type { DirectoryState } from '@/lib/directory';
import { directoryMatchResponse } from '@/lib/directoryMatchResponse';
import { dRepPhraseProcessor } from '@/lib/utils';
import axiosInstance from '@/services/axiosInstance';

export function DirectoryMatchProvider({
  children,
  state,
}: {
  children: ReactNode;
  state: DirectoryState;
}) {
  const session = useGovernanceSession();
  const viewer = session.data?.role === 'delegator' ? session.data : null;
  const identity =
    viewer && JSON.stringify([viewer.credential, viewer.expiresAt]);
  const [lastEligible, setLastEligible] = useState<string | null>(null);
  const { query, ...params } = state;
  const result = useQuery({
    queryKey: ['directory-match', identity, state],
    enabled: !!identity && !session.isError,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const { data } = await axiosInstance.get('/dreps', {
        params: {
          ...params,
          s: dRepPhraseProcessor(query),
          includeMatch: 'true',
        },
        signal,
      });
      return directoryMatchResponse.parse(data);
    },
  });
  const failed = !!identity && (session.isError || result.isError);
  const loading = !!identity && !failed && result.isPending;
  const data =
    identity && !failed && result.data?.matchEligible ? result.data : undefined;
  const knownEligible = identity !== null && lastEligible === identity;
  const eligibility = data
    ? identity
    : loading || failed
      ? knownEligible
        ? identity
        : null
      : null;
  if (eligibility !== lastEligible) setLastEligible(eligibility);
  const ineligible = !!identity && !loading && !failed && !data;
  return (
    <DirectoryMatchContext.Provider
      value={{
        data,
        ranked:
          state.sort === 'match' && data
            ? { data, order: state.order }
            : undefined,
        canSort: !!data || (loading && knownEligible),
        showColumn: !!data || failed || (loading && knownEligible),
        loading,
        failed: failed || session.isError,
        prompt:
          session.isError || session.isPending
            ? null
            : !viewer
              ? 'signIn'
              : ineligible
                ? 'signal'
                : null,
        retry: () =>
          void (session.isError ? session.refetch() : result.refetch()),
      }}
    >
      {children}
    </DirectoryMatchContext.Provider>
  );
}

type MatchPage = ReturnType<typeof directoryMatchResponse.parse>;
const DirectoryMatchContext = createContext<{
  data?: MatchPage;
  ranked?: { data: MatchPage; order: string };
  canSort: boolean;
  showColumn: boolean;
  loading: boolean;
  failed: boolean;
  prompt: 'signIn' | 'signal' | null;
  retry: () => void;
} | null>(null);

export const useDirectoryMatch = () => useContext(DirectoryMatchContext);
