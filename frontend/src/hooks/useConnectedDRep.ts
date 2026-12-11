'use client';

import { useWallet } from '@/context/globalContext';
import { useGetOwnership } from '@/hooks/useGetOwnership';
import { useGetAdaHolderCurrentDelegationQuery } from '@/hooks/useGetAdaHolderCurrentDelegationQuery';
import { useGetSingleDRepQuery } from '@/hooks/useGetSingleDRepQuery';
import { isVotingOptionView } from '@/lib/drepDisplay';

/**
 * The connected wallet's DRep standing: whether it owns its claimed profile,
 * where it delegates, and the DRep record for whichever of the two applies.
 */
export function useConnectedDRep() {
  const { wallet, user } = useWallet();
  const connected = wallet.isConnected;
  const profileId =
    user.dRepProfilesClaimed?.[0]?.claimedDRepBech32 || wallet.dRepIdBech32;
  const {
    ownership,
    isOwnershipLoading,
    isError: isOwnershipError,
  } = useGetOwnership({
    drepId: connected ? profileId || '' : '',
    voterId: connected
      ? wallet.dRepIdBech32 || wallet.stakeKeyBech32 || ''
      : '',
  });
  const owner =
    connected &&
    !isOwnershipLoading &&
    !isOwnershipError &&
    ownership?.result === true;
  const {
    currentDelegation,
    isCurrentDelegationLoading,
    isCurrentDelegationError,
  } = useGetAdaHolderCurrentDelegationQuery(
    connected ? wallet.stakeKey || undefined : undefined,
  );
  const delegation =
    connected && !isCurrentDelegationLoading && !isCurrentDelegationError
      ? currentDelegation?.drep_view
      : undefined;
  const special = isVotingOptionView(delegation);
  let lookupId = special ? undefined : delegation || undefined;
  if (owner) lookupId = profileId || undefined;
  const { dRep } = useGetSingleDRepQuery(lookupId);
  return {
    connected,
    profileId,
    owner,
    isOwnershipLoading,
    isOwnershipError,
    delegation,
    special,
    isCurrentDelegationLoading,
    isCurrentDelegationError,
    dRep,
  };
}
