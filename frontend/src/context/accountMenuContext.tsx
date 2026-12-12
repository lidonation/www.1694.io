'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import { useWallet } from './globalContext';
import { useGetVoterClaimedProfilesQuery } from '@/hooks/useGetVoterClaimedProfilesQuery';
import { useProfileOwnership } from '@/hooks/useProfileOwnership';
import { getItemFromLocalStorage, WALLET_LS_KEY } from '@/lib';
import { AuthMethod } from '../../types/auth';
import type { AccountMenuModel } from '@/hooks/accountMenu.types';

const AccountMenuContext = createContext<AccountMenuModel | null>(null);

export function AccountMenuProvider({ children }: { children: ReactNode }) {
  const inherited = useContext(AccountMenuContext);
  const { wallet, activeWallet } = useWallet();
  const { isConnected, dRepIdBech32, stakeKeyBech32 } = wallet;
  const accountKey = isConnected
    ? `${activeWallet}:${stakeKeyBech32}:${dRepIdBech32}`
    : '';
  if (inherited) return <>{children}</>;
  return <AccountMenuSession key={accountKey}>{children}</AccountMenuSession>;
}

function AccountMenuSession({ children }: { children: ReactNode }) {
  const { wallet, activeWallet } = useWallet();
  const { isConnected, dRepIdBech32, stakeKeyBech32 } = wallet;
  const [selectedId, setSelectedId] = useState('');
  const { claimedProfiles, isClaimedProfilesLoading, fetchError } =
    useGetVoterClaimedProfilesQuery(
      isConnected ? dRepIdBech32 || undefined : undefined,
      isConnected ? stakeKeyBech32 || undefined : undefined,
    );
  const profiles =
    isConnected &&
    !isClaimedProfilesLoading &&
    !fetchError &&
    Array.isArray(claimedProfiles)
      ? [
          ...new Map(
            claimedProfiles.map(
              (profile) => [profile.claimedDRepBech32, profile] as const,
            ),
          ).values(),
        ]
      : [];
  const selected = profiles.some(
    (profile) => profile.claimedDRepBech32 === selectedId,
  )
    ? selectedId
    : '';
  const profileId = isConnected
    ? selected || profiles[0]?.claimedDRepBech32 || dRepIdBech32 || ''
    : '';
  const ownership = useProfileOwnership(profileId);
  const loginFile = activeWallet === AuthMethod.CARDANO_SIGNER;
  const walletId =
    isConnected && !loginFile && typeof window !== 'undefined'
      ? getItemFromLocalStorage(`${WALLET_LS_KEY}_name`)
      : '';
  const walletName =
    typeof walletId === 'string' && walletId
      ? window.cardano?.[walletId]?.name || walletId
      : '';

  return (
    <AccountMenuContext.Provider
      value={{
        profileId,
        voterId: isConnected ? dRepIdBech32 || stakeKeyBech32 || '' : '',
        address: isConnected ? stakeKeyBech32 || dRepIdBech32 || '' : '',
        walletName,
        loginFile,
        profiles,
        ownership,
        canClaimProfile:
          ownership.state === 'owner-unclaimed' ||
          ownership.state === 'not-owner' ||
          (!profileId && !isClaimedProfilesLoading && !fetchError),
        selectProfile: (id) => {
          if (profiles.some((profile) => profile.claimedDRepBech32 === id))
            setSelectedId(id);
        },
      }}
    >
      {children}
    </AccountMenuContext.Provider>
  );
}

export function useAccountMenu(): AccountMenuModel {
  const model = useContext(AccountMenuContext);
  if (!model) throw new Error('Account menu requires AccountMenuProvider');
  return model;
}
