'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/context/authContext';
import { authService } from '@/auth/authService';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getGovernanceSession,
  endGovernanceSession,
  sessionMatchesAccount,
  type GovernanceSession,
} from '@/auth/governanceSession';
import { responseStatus } from '@/services/requests/votingCenter';

export const governanceSessionKey = ['governance-session'] as const;

/** The Voting Center session for this browser; null when signed out or refused. */
export function useGovernanceSession(enabled = true) {
  const client = useQueryClient();
  useEffect(
    () =>
      authService.onWalletSessionChange(() => {
        void client.cancelQueries({ queryKey: governanceSessionKey });
        client.setQueryData(governanceSessionKey, null);
        client.removeQueries({ queryKey: ['voting-center'] });
        client.removeQueries({ queryKey: ['survey-answer-roles'] });
      }),
    [client],
  );
  return useQuery<GovernanceSession | null>({
    queryKey: governanceSessionKey,
    enabled,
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

/**
 * The governance session, ended as soon as a different site account is signed in,
 * so one account's verified role never carries over to the next.
 */
export function useAccountBoundSession() {
  const session = useGovernanceSession();
  const setSession = useSetGovernanceSession();
  const { isAuthenticated, accountInfo } = useAuth();
  const stakeAddress = isAuthenticated
    ? accountInfo?.stakeKeyBech32
    : undefined;
  const drepId = accountInfo?.dRepInfo?.dRepIdBech32;
  const data = session.data;
  const [binding, setBinding] = useState<{
    stake?: string;
    invalidated?: GovernanceSession;
  }>({ stake: stakeAddress });
  if (stakeAddress && binding.stake !== stakeAddress)
    setBinding({
      stake: stakeAddress,
      invalidated: binding.stake && data?.role === 'drep' ? data : undefined,
    });
  // Without a discovered DRep key there is nothing to compare; still refuse a role after a site account switch.
  const stale = Boolean(
    data &&
    stakeAddress &&
    (data === binding.invalidated ||
      ((data.role === 'delegator' ||
        data.role === 'stakeholder' ||
        (data.role === 'drep' && drepId)) &&
        !sessionMatchesAccount(data, { stakeAddress, drepId }))),
  );
  const { refetch } = session;
  useEffect(() => {
    if (!stale) return;
    void endGovernanceSession().then(
      () => setSession(null),
      () => refetch(),
    );
    // setSession is recreated each render; the stale flag drives this effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stale, refetch]);
  const votingSession = !data
    ? data
    : data.role === 'stakeholder'
      ? data.delegatedTo
        ? { ...data, role: 'delegator' as const }
        : null
      : data.role === 'keyholder'
        ? null
        : data;
  return { session: { ...session, data: votingSession }, setSession, stale };
}
