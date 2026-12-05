'use client';

import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/authContext';
import { endSession, sessionGeneration } from '@/auth/sessionState';
import { getEntityMe } from '@/services/requests/getEntityMe';
import type {
  EntityOwnership,
  EntityOwnershipState,
} from './entityOwnership.types';

export function useEntityOwnership(
  slug: string,
  claimed: boolean,
): EntityOwnership {
  const { isAuthenticated, isAuthenticating, accountInfo, sessionChange } =
    useAuth();
  const generation = sessionGeneration();
  const address = isAuthenticated
    ? accountInfo?.addressBech32 || accountInfo?.stakeKeyBech32 || ''
    : '';
  const identity = isAuthenticated
    ? accountInfo?.stakeKeyBech32 || address
    : 'visitor';
  const query = useQuery({
    queryKey: ['entity-me', slug, isAuthenticated, identity, generation],
    queryFn: async ({ signal }) => {
      const answer = await getEntityMe(slug, signal);
      if (isAuthenticated && answer.state === 'not_signed_in')
        endSession(generation);
      return answer;
    },
    enabled: !isAuthenticating && !sessionChange && !!slug,
    gcTime: 0,
    staleTime: 0,
    retry: false,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });
  let state: EntityOwnershipState;
  const answer = query.data;
  let claim: EntityOwnership['claim'];
  let visitorState: EntityOwnershipState = 'visitor';
  if (claimed) visitorState = 'hidden';
  else if (answer?.claimPending) visitorState = 'pending';
  if (isAuthenticating || sessionChange || query.isPending || query.isFetching)
    state = 'checking';
  else if (query.isError || !answer) state = 'unavailable';
  else if (!isAuthenticated || answer.state === 'not_signed_in') {
    state = visitorState;
  } else if (answer.state === 'manager') {
    state = 'approved';
    claim = answer.claim;
  } else if (answer.state === 'claim' && answer.claim) {
    state = answer.claim.state;
    claim = answer.claim;
  } else if (answer.state === 'managed_by_another') state = 'not-manager';
  else state = visitorState;
  return {
    state,
    isManager: state === 'approved',
    address,
    claim,
    retry: () => query.refetch(),
  };
}
