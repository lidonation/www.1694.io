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
  const failed =
    session.isError || (!!identity && result.isError && !result.isFetching);
  const loading =
    !!identity &&
    !failed &&
    (result.isPending || (result.isError && result.isFetching));
  const data =
    identity && !failed && !loading && result.data?.matchEligible
      ? result.data
      : undefined;
  const knownEligible = identity !== null && lastEligible === identity;
  const showPendingColumn = loading && knownEligible;
  if (data && !knownEligible) setLastEligible(identity);
  else if (lastEligible && (!knownEligible || (!data && !loading && !failed))) {
    setLastEligible(null);
  }
  let prompt: MatchPrompt = null;
  if (!session.isPending && !failed) {
    if (!viewer) prompt = 'signIn';
    else if (!loading && !data) prompt = 'signal';
  }
  return (
    <DirectoryMatchContext.Provider
      value={{
        data,
        ranked:
          state.sort === 'match' && data
            ? { data, order: state.order }
            : undefined,
        canSort: !!data || showPendingColumn,
        showColumn:
          !!data ||
          showPendingColumn ||
          (!!identity && (failed || result.isError)),
        loading,
        failed,
        prompt,
        retry: () =>
          void (session.isError ? session.refetch() : result.refetch()),
      }}
    >
      {children}
    </DirectoryMatchContext.Provider>
  );
}

type MatchPrompt = 'signIn' | 'signal' | null;
type MatchPage = ReturnType<typeof directoryMatchResponse.parse>;
const DirectoryMatchContext = createContext<{
  data?: MatchPage;
  ranked?: { data: MatchPage; order: string };
  canSort: boolean;
  showColumn: boolean;
  loading: boolean;
  failed: boolean;
  prompt: MatchPrompt;
  retry: () => void;
} | null>(null);

export const useDirectoryMatch = () => useContext(DirectoryMatchContext);
