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
  const anonymousClaimed =
    claimed && !isAuthenticated && !isAuthenticating && !sessionChange;
  const query = useQuery({
    queryKey: ['entity-me', slug, isAuthenticated, identity, generation],
    queryFn: async ({ signal }) => {
      const answer = await getEntityMe(slug, signal);
      if (isAuthenticated && answer.state === 'not_signed_in')
        endSession(generation);
      return answer;
    },
    // A signed-out visitor on a claimed profile sees no band whatever the
    // answer, so the private read is skipped.
    enabled: !isAuthenticating && !sessionChange && !!slug && !anonymousClaimed,
    gcTime: 0,
    staleTime: 0,
    retry: false,
    refetchOnMount: 'always',
    // Identity and session changes re-key the query and Try again re-checks.
    // A focus refetch would flip a settled answer to `checking` and unmount
    // every EntityOwnerAccess child (see useGetOwnership).
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  let state: EntityOwnershipState;
  const answer = query.data;
  let claim: EntityOwnership['claim'];
  let management: EntityOwnership['management'];
  let removed: EntityOwnership['removed'];
  let visitorState: EntityOwnershipState = 'visitor';
  if (claimed) visitorState = 'hidden';
  else if (answer?.claimPending) visitorState = 'pending';
  if (anonymousClaimed) state = 'hidden';
  else if (
    isAuthenticating ||
    sessionChange ||
    query.isPending ||
    query.isFetching
  )
    state = 'checking';
  else if (query.isError || !answer) state = 'unavailable';
  else if (!isAuthenticated || answer.state === 'not_signed_in') {
    state = visitorState;
  } else if (answer.state === 'manager') {
    state = 'approved';
    claim = answer.claim;
    management = {
      managers: answer.managers ?? [],
      claimWaitingSince: answer.claimWaitingSince ?? null,
      secondManager: answer.secondManager ?? null,
    };
  } else if (answer.state === 'claim' && answer.claim) {
    state = answer.claim.state;
    claim = answer.claim;
  } else if (answer.state === 'managed_by_another') state = 'not-manager';
  else {
    // A removed manager reads the visitor's profile, with the removal above it.
    state = visitorState;
    if (answer.state === 'no_longer_manager' && answer.removedAt)
      removed = { at: answer.removedAt, reason: answer.reason ?? '' };
  }
  return {
    state,
    isManager: state === 'approved',
    address,
    claim,
    management,
    removed,
    retry: () => query.refetch(),
  };
}
