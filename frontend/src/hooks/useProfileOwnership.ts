'use client';

import { useAuth } from '@/context/authContext';
import { useGetOwnership } from './useGetOwnership';
import { useGetVoterClaimedProfilesQuery } from './useGetVoterClaimedProfilesQuery';
import { compareDRepIDs } from '@/lib';
import type {
  ProfileOwnership,
  ProfileOwnershipState,
} from './profileOwnership.types';

export function useProfileOwnership(drepId: string): ProfileOwnership {
  const { isAuthenticated, isAuthenticating, accountInfo } = useAuth();
  const sessionStake =
    isAuthenticated && !isAuthenticating
      ? accountInfo?.stakeKeyBech32 || ''
      : '';
  const voterId =
    isAuthenticated && !isAuthenticating
      ? accountInfo?.dRepInfo?.dRepIdBech32 || ''
      : '';
  const {
    ownership,
    isOwnershipLoading,
    isOwnershipFetching,
    isError,
    refetch,
  } = useGetOwnership({ drepId, voterId });
  const {
    claimedProfiles,
    isClaimedProfilesLoading,
    isClaimedProfilesFetching,
    fetchError,
    refetch: refetchClaims,
  } = useGetVoterClaimedProfilesQuery(
    voterId || undefined,
    sessionStake || undefined,
  );

  let state: ProfileOwnershipState;
  if (isAuthenticating) state = 'checking';
  else if (!isAuthenticated) state = 'visitor';
  else if (!drepId) state = 'unavailable';
  else if (
    sessionStake &&
    (isClaimedProfilesLoading || isClaimedProfilesFetching)
  )
    state = 'checking';
  else if (sessionStake && (fetchError || !Array.isArray(claimedProfiles)))
    state = 'unavailable';
  else if (
    sessionStake &&
    claimedProfiles.some((profile) =>
      compareDRepIDs(profile.claimedDRepBech32, drepId),
    )
  )
    state = 'owner-claimed';
  else if (!voterId) state = sessionStake ? 'not-owner' : 'unavailable';
  else if (isOwnershipLoading || isOwnershipFetching) state = 'checking';
  else if (isError || typeof ownership?.result !== 'boolean')
    state = 'unavailable';
  else if (!ownership.result) state = 'not-owner';
  else if (isClaimedProfilesLoading) state = 'checking';
  else if (fetchError || !Array.isArray(claimedProfiles)) state = 'unavailable';
  else
    state = claimedProfiles.some((profile) =>
      compareDRepIDs(profile.claimedDRepBech32, drepId),
    )
      ? 'owner-claimed'
      : 'owner-unclaimed';

  return {
    state,
    isOwner: state === 'owner-claimed' || state === 'owner-unclaimed',
    address: isAuthenticated
      ? accountInfo?.addressBech32 || accountInfo?.stakeKeyBech32 || ''
      : '',
    retry: async () => {
      await Promise.all([refetch(), refetchClaims()]);
    },
  };
}
