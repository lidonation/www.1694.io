'use client';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useEffect, useEffectEvent, useState, type ReactNode } from 'react';
import { useAuth } from '@/context/authContext';
import { useWallet } from '@/context/globalContext';
import { useProfileOwnership } from '@/hooks/useProfileOwnership';
import { useGetVoterClaimedProfilesQuery } from '@/hooks/useGetVoterClaimedProfilesQuery';
import { StatePanel } from '@/components/ui/StatePanel';
import { OnlineButton } from '@/components/offline/OnlineOnly';
import { Button } from '@/components/ui/Button';

export function ProfileEditAccess({ children }: { children: ReactNode }) {
  const t = useTranslations('profileEdit');
  const { isAuthenticated, isAuthenticating, accountInfo, requestSignIn } =
    useAuth();
  const {
    user: { dRepClaimInfo },
    setUserInfo,
  } = useWallet();
  const selected = dRepClaimInfo.dRepIDToClaimBech32;
  // A profile's Edit link names its DRep (#307), so a new tab or a stale
  // selection from another profile still opens the linked one. Ownership is
  // rechecked below, so the query can only choose, never grant.
  const linked = useSearchParams()?.get('drep') || null;
  const selectLinked = useEffectEvent((id: string) => {
    if (id !== selected)
      void setUserInfo({
        dRepClaimInfo: { dRepIDToClaimBech32: id, isCurrentlyClaiming: 'yes' },
      });
  });
  useEffect(() => {
    if (linked) selectLinked(linked);
  }, [linked]);
  const voter = accountInfo?.dRepInfo?.dRepIdBech32;
  const { claimedProfiles, isClaimedProfilesLoading, fetchError, refetch } =
    useGetVoterClaimedProfilesQuery(
      isAuthenticated ? voter : undefined,
      isAuthenticated ? accountInfo?.stakeKeyBech32 || undefined : undefined,
    );
  if (isAuthenticating) return <p role="status">{t('sessionChecking')}</p>;
  if (linked && linked !== selected)
    return <p role="status">{t('ownershipChecking')}</p>;
  if (!isAuthenticated)
    return (
      <StatePanel headingLevel={1} title={t('signInTitle')}>
        <p>{t('signInBody')}</p>
        <OnlineButton onClick={() => requestSignIn()}>
          {t('signIn')}
        </OnlineButton>
      </StatePanel>
    );
  if (!selected) {
    const ids = [
      ...new Set(
        [
          voter,
          ...(claimedProfiles ?? []).map(
            (profile) => profile.claimedDRepBech32,
          ),
        ].filter((id): id is string => !!id),
      ),
    ];
    return (
      <StatePanel headingLevel={1} title={t('chooseProfile')}>
        {isClaimedProfilesLoading && (
          <p role="status">{t('profilesLoading')}</p>
        )}
        {fetchError && (
          <>
            <p>{t('profilesError')}</p>
            <Button onClick={() => void refetch()}>{t('retry')}</Button>
          </>
        )}
        {!isClaimedProfilesLoading && !fetchError && !ids.length && (
          <p>{t('profilesEmpty')}</p>
        )}
        <ul className="mt-space-4 gap-space-3 flex min-w-0 flex-col">
          {ids.map((id) => (
            <li className="break-all" key={id}>
              <Button
                variant="secondary"
                onClick={() =>
                  void setUserInfo({
                    dRepClaimInfo: {
                      dRepIDToClaimBech32: id,
                      isCurrentlyClaiming: 'yes',
                    },
                  })
                }
              >
                {id}
              </Button>
            </li>
          ))}
        </ul>
      </StatePanel>
    );
  }
  return (
    <SelectedProfileAccess key={selected} id={selected}>
      {children}
    </SelectedProfileAccess>
  );
}

function SelectedProfileAccess({
  id,
  children,
}: {
  id: string;
  children: ReactNode;
}) {
  const t = useTranslations('profileEdit');
  const ownership = useProfileOwnership(id);
  const [checked, setChecked] = useState(false);
  const {
    user: { dRepClaimInfo },
    setUserInfo,
  } = useWallet();
  const retryOnEntry = useEffectEvent(() => ownership.retry());
  useEffect(() => {
    let current = true;
    void retryOnEntry().then(
      () => {
        if (current) setChecked(true);
      },
      () => {
        if (current) setChecked(true);
      },
    );
    return () => {
      current = false;
    };
  }, [id]);
  const retryDetails = () =>
    void setUserInfo({
      dRepClaimInfo: { dRepIDToClaimBech32: id, isCurrentlyClaiming: 'yes' },
    });
  if (!checked || ownership.state === 'checking')
    return <p role="status">{t('ownershipChecking')}</p>;
  if (ownership.state === 'not-owner')
    return (
      <StatePanel headingLevel={1} title={t('deniedTitle')}>
        <p>{t('deniedBody')}</p>
      </StatePanel>
    );
  if (!ownership.isOwner)
    return (
      <StatePanel headingLevel={1} title={t('ownershipUnavailable')}>
        <p>{t('ownershipUnavailableBody')}</p>
        <Button onClick={() => void ownership.retry()}>{t('retry')}</Button>
      </StatePanel>
    );
  if (dRepClaimInfo.metadataLoadFailed)
    return (
      <StatePanel headingLevel={1} title={t('detailsUnavailable')}>
        <p>{t('detailsUnavailableBody')}</p>
        <Button onClick={retryDetails}>{t('retry')}</Button>
      </StatePanel>
    );
  if (
    !dRepClaimInfo.hasLoadedClaimMetadata ||
    dRepClaimInfo.isFetchingMetadataForClaim
  )
    return <p role="status">{t('loading')}</p>;
  return children;
}
