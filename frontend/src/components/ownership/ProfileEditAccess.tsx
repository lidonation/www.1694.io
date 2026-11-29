'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { useAuth } from '@/context/authContext';
import { useWallet } from '@/context/globalContext';
import { useProfileOwnership } from '@/hooks/useProfileOwnership';
import { useGetVoterClaimedProfilesQuery } from '@/hooks/useGetVoterClaimedProfilesQuery';
import { StatePanel } from '@/components/ui/StatePanel';
import { Button } from '@/components/ui/Button';

export function ProfileEditAccess({ children }: { children: ReactNode }) {
  const { isAuthenticated, isAuthenticating, accountInfo, requestSignIn } =
    useAuth();
  const {
    user: { dRepClaimInfo },
    setUserInfo,
  } = useWallet();
  const selected = dRepClaimInfo.dRepIDToClaimBech32;
  const voter = accountInfo?.dRepInfo?.dRepIdBech32;
  const { claimedProfiles, isClaimedProfilesLoading, fetchError, refetch } =
    useGetVoterClaimedProfilesQuery(isAuthenticated ? voter : undefined);
  if (isAuthenticating) return <p role="status">Checking your session…</p>;
  if (!isAuthenticated)
    return (
      <StatePanel headingLevel={1} title="Sign in to edit your profile">
        <p>Sign in to continue here. Your saved draft stays on this browser.</p>
        <Button onClick={() => requestSignIn()}>Sign in</Button>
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
      <StatePanel headingLevel={1} title="Choose a profile to edit">
        {isClaimedProfilesLoading && (
          <p role="status">Loading your profiles…</p>
        )}
        {fetchError && (
          <>
            <p>Your profiles could not be loaded.</p>
            <Button onClick={() => void refetch()}>Try again</Button>
          </>
        )}
        {!isClaimedProfilesLoading && !fetchError && !ids.length && (
          <p>No profiles are available for this account.</p>
        )}
        <ul className="mt-4 flex min-w-0 flex-col gap-3">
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
  const ownership = useProfileOwnership(id);
  const [checked, setChecked] = useState(false);
  const {
    user: { dRepClaimInfo },
    setUserInfo,
  } = useWallet();
  useEffect(() => {
    let current = true;
    void ownership.retry().then(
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
    return <p role="status">Checking profile ownership…</p>;
  if (ownership.state === 'not-owner')
    return (
      <StatePanel headingLevel={1} title="You cannot edit this profile">
        <p>
          This profile belongs to another account. No changes have been made.
        </p>
      </StatePanel>
    );
  if (!ownership.isOwner)
    return (
      <StatePanel headingLevel={1} title="Ownership check unavailable">
        <p>We could not confirm that you own this profile.</p>
        <Button onClick={() => void ownership.retry()}>Try again</Button>
      </StatePanel>
    );
  if (dRepClaimInfo.metadataLoadFailed)
    return (
      <StatePanel headingLevel={1} title="Profile details unavailable">
        <p>
          Your current published details could not be loaded. Editing is
          unavailable so nothing is overwritten.
        </p>
        <Button onClick={retryDetails}>Try again</Button>
      </StatePanel>
    );
  if (
    !dRepClaimInfo.hasLoadedClaimMetadata ||
    dRepClaimInfo.isFetchingMetadataForClaim
  )
    return <p role="status">Loading profile details…</p>;
  return children;
}
