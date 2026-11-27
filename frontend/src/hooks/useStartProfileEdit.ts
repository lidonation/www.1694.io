'use client';

import { useWallet } from '@/context/globalContext';
import { setItemToLocalStorage } from '@/lib';

/** Hands a claimed profile to the edit workflow as its draft. */
export function useStartProfileEdit(profileId?: string | null) {
  const { setUserInfo } = useWallet();
  return () => {
    setUserInfo({ dRepClaimInfo: { dRepIDToClaimBech32: profileId } });
    setItemToLocalStorage('isUpdating', true);
  };
}
