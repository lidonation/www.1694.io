'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { useAuth } from '@/context/authContext';
import { authService } from '@/auth/authService';
import {
  useQuery,
  useQueryClient,
  type QueryClient,
  type UseQueryResult,
} from '@tanstack/react-query';
import {
  getGovernanceSession,
  getVerifiedRoles,
  endGovernanceSession,
  sessionMatchesAccount,
  type GovernanceSession,
} from '@/auth/governanceSession';
import { ACCOUNT_SETTINGS } from '@/lib/settings/definitions';
import { settings } from '@/lib/settings/service';
import { responseStatus } from '@/services/requests/votingCenter';

export const governanceSessionKey = ['governance-session'] as const;

const subscribe = () => () => {};
const inBrowser = () => true;
const onServer = () => false;

/**
 * Shows a read as still loading while its part of the page hydrates. The header
 * can cache the answer before React reaches a later part, whose server HTML was
 * drawn without it, and React then throws that part away as a mismatch.
 */
function useReadAfterHydration<T>(
  read: UseQueryResult<T>,
  enabled: boolean,
): UseQueryResult<T> {
  const hydrated = useSyncExternalStore(subscribe, inBrowser, onServer);
  if (hydrated) return read;
  return {
    ...read,
    data: undefined,
    error: null,
    status: 'pending',
    fetchStatus: enabled ? 'fetching' : 'idle',
    isPending: true,
    isSuccess: false,
    isError: false,
    isLoading: enabled,
    isInitialLoading: enabled,
    isFetching: enabled,
    isRefetching: false,
  } as UseQueryResult<T>;
}

/** The Voting Center session for this browser; null when signed out or refused. */
export function useGovernanceSession(enabled = true, recheckOnMount = false) {
  const client = useQueryClient();
  useEffect(
    () =>
      authService.onWalletSessionChange(() => {
        setGovernanceSession(client, null);
        client.removeQueries({ queryKey: ['survey-answer-roles'] });
      }),
    [client],
  );
  const read = useQuery<GovernanceSession | null>({
    queryKey: governanceSessionKey,
    enabled,
    queryFn: async ({ signal }) => {
      try {
        const session = await getGovernanceSession();
        signal.throwIfAborted();
        if (!session) forgetRoleData(client);
        return session;
      } catch (error) {
        signal.throwIfAborted();
        const status = responseStatus(error);
        if (status !== 401 && status !== 403) throw error;
        forgetRoleData(client);
        return null;
      }
    },
    retry: false,
    refetchOnMount: recheckOnMount ? 'always' : true,
    refetchOnWindowFocus: false,
    staleTime: 30_000,
  });
  return useReadAfterHydration(read, enabled);
}

/** Drops everything read for a role, in memory and in the settings database. */
function forgetRoleData(client: QueryClient) {
  client.removeQueries({ queryKey: ['voting-center'] });
  void settings.resetAll(ACCOUNT_SETTINGS);
}

export function setGovernanceSession(
  client: QueryClient,
  session: GovernanceSession | null,
) {
  void client.cancelQueries({ queryKey: governanceSessionKey });
  client.setQueryData(governanceSessionKey, session);
  forgetRoleData(client);
}

export function useSetGovernanceSession() {
  const client = useQueryClient();
  return (session: GovernanceSession | null) =>
    setGovernanceSession(client, session);
}

/** Under `voting-center`, so any governance session change drops it with the rest. */
export const verifiedRolesKey = ['voting-center', 'roles'] as const;

/** Every role this browser holds a verified proof for, active or not. */
export function useVerifiedRoles(enabled = true) {
  const read = useQuery({
    queryKey: verifiedRolesKey,
    queryFn: async () => {
      const roles = await getVerifiedRoles();
      return Array.isArray(roles) ? roles : [];
    },
    enabled,
    retry: false,
    staleTime: 30_000,
  });
  return useReadAfterHydration(read, enabled);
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
  return {
    session: { ...session, data: votingCenterSession(data) },
    setSession,
    stale,
  };
}

/**
 * The role the Voting Center API acts for: a delegated stakeholder votes and is
 * notified as a delegator, and a keyholder or undelegated stakeholder has no
 * Voting Center role.
 */
export function votingCenterSession<
  T extends GovernanceSession | null | undefined,
>(data: T): T | null {
  if (!data) return data;
  if (data.role === 'stakeholder')
    return data.delegatedTo ? { ...data, role: 'delegator' as const } : null;
  return data.role === 'keyholder' ? null : data;
}
