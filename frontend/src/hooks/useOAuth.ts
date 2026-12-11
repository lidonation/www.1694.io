'use client';
import { useQuery } from '@tanstack/react-query';
import { getOAuthProviders } from '@/services/requests/oAuthQueries';
export const useOAuth = (stakeKeyBech32?: string) => {
  const { data: oAuthProviders, isLoading: isLoadingOAuthProviders } = useQuery(
    {
      queryKey: ['oauth', 'providers', stakeKeyBech32],
      queryFn: () => getOAuthProviders(),
      enabled: !!stakeKeyBech32,
      staleTime: 0,
    },
  );
  return { oAuthProviders, isLoadingOAuthProviders };
};
