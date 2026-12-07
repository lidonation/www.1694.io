'use client';
import { useAuth } from '@/context/authContext';
import { useRouter } from '@/navigation';
import { PATHS } from '@/constants/paths';
import React, { useEffect, useEffectEvent, useRef } from 'react';
import { compareDRepIDs } from '@/lib';
import { ProfileDraftNotice } from '@/components/profiles/ProfileDraftNotice';
import { OwnershipBand } from '@/components/ownership/OwnershipBand';
import { useProfileOwnership } from '@/hooks/useProfileOwnership';
import { useGetDRepMetadataQuery } from '@/hooks/useGetDRepMetadataQuery';
import { useGetAdaHolderCurrentDelegationQuery } from '@/hooks/useGetAdaHolderCurrentDelegationQuery';
import { useDelegateTodRep } from '@/hooks/useDelegateToDRep';
import { SingleDRep } from '../../../types/api';
import { useWallet } from '@/context/globalContext';
import { ProfileParticipation } from './ProfileParticipation';
import { useDRepRationaleRate } from '@/hooks/useDRepRationaleRate';
import { useGetDRepParticipationQuery } from '@/hooks/useGetDRepParticipationQuery';
import {
  DRepProfile,
  ProfileChainLoading,
  type ProfileOverviewChrome,
} from '@/components/profiles/DRepProfile';
import {
  profileKind,
  profileMetadataState,
} from '@/components/profiles/profileStates';
interface DynamicDRepProfileCardProps {
  drep: SingleDRep;
  voterId: string;
  loading?: boolean;
  frame?: ProfileOverviewChrome;
  content?: React.ReactNode;
}
const DynamicDRepProfileCard: React.FC<DynamicDRepProfileCardProps> = ({
  drep,
  voterId,
  loading,
  frame,
  content,
}) => {
  const { requestSignIn, pendingIntent, takeIntent } = useAuth();
  const router = useRouter();
  const {
    wallet: { stakeKey },
    setUserInfo,
  } = useWallet();
  const { delegate, isDelegating } = useDelegateTodRep();
  const automatic = profileKind(drep) === 'automatic';
  const { metadata, isMetadataLoading, metadataError, refetchMetadata } =
    useGetDRepMetadataQuery(
      !automatic && drep?.metadata?.json_metadata == null ? voterId : '',
    );
  const {
    currentDelegation,
    isCurrentDelegationError,
    isCurrentDelegationLoading,
  } = useGetAdaHolderCurrentDelegationQuery(stakeKey);
  const {
    participationData,
    isParticipationDataLoading,
    participationDataError,
  } = useGetDRepParticipationQuery(automatic ? '' : voterId);

  const rationale = useDRepRationaleRate(
    automatic || loading || content !== undefined ? '' : voterId,
  );

  const isDelegated =
    !isCurrentDelegationError &&
    !isCurrentDelegationLoading &&
    !!currentDelegation?.drep_view &&
    compareDRepIDs(drep?.view, currentDelegation.drep_view);
  const ownerControls = useRef<HTMLDivElement>(null);
  const canOwn = profileKind(drep) === 'drep';
  const ownership = useProfileOwnership(drep?.view || voterId || '');
  const resumeClaim = useEffectEvent(() => {
    const intent = takeIntent('claim');
    if (
      canOwn &&
      intent?.kind === 'claim' &&
      ownership.state === 'owner-unclaimed'
    )
      router.push(PATHS.claimDrepProfile(intent.drepId));
  });
  useEffect(() => {
    if (
      pendingIntent?.kind !== 'claim' ||
      pendingIntent.drepId !== (drep?.view || voterId) ||
      ['visitor', 'checking', 'unavailable'].includes(ownership.state)
    )
      return;
    resumeClaim();
  }, [pendingIntent, ownership.state, drep?.view, voterId]);
  const activeMetadata = drep?.metadata?.json_metadata ?? metadata;

  const metadataState = profileMetadataState({
    metadata: activeMetadata,
    loading: isMetadataLoading && activeMetadata == null,
    error: activeMetadata == null ? metadataError : null,
  });
  const handleDelegate = () => {
    delegate(drep?.view, { isRetired: drep?.retired });
  };

  const handleEditProfile = () => {
    if (canOwn) {
      setUserInfo({
        dRepClaimInfo: {
          dRepIDToClaimBech32: drep?.view,
        },
      });
    }
  };

  const editHref = PATHS.editDrepProfileFor(drep?.view || voterId);
  const ownerContent = (
    <div ref={ownerControls} className="flex min-w-0 flex-col gap-4">
      <OwnershipBand
        {...ownership}
        drepId={drep?.view || voterId}
        onSignIn={() =>
          requestSignIn({ kind: 'claim', drepId: drep?.view || voterId })
        }
        onRetry={ownership.retry}
        onEdit={handleEditProfile}
        editHref={editHref}
        notesAvailable={false}
      />
      {canOwn && ownership.isOwner && (
        <ProfileDraftNotice
          afterDiscardFocus={() =>
            ownerControls.current?.querySelector<HTMLAnchorElement>('a') ?? null
          }
          key={drep?.view || voterId}
          drepId={drep?.view || voterId}
          continueHref={
            ownership.state === 'owner-claimed'
              ? editHref
              : PATHS.claimDrepProfile(drep?.view || voterId)
          }
          onContinue={
            ownership.state === 'owner-claimed' ? handleEditProfile : undefined
          }
        />
      )}
    </div>
  );
  if (loading) return <ProfileChainLoading />;
  return (
    <DRepProfile
      drep={drep}
      frame={frame}
      content={content}
      metadataState={metadataState}
      onRetryMetadata={() => {
        void refetchMetadata();
      }}
      onDelegate={handleDelegate}
      delegating={!!isDelegating}
      isDelegated={isDelegated}
      ownerContent={ownerContent}
      participationData={participationData}
      rationale={rationale}
      participationLoading={isParticipationDataLoading}
      participationFailed={!!participationDataError}
      participation={
        <ProfileParticipation
          data={participationData}
          loading={isParticipationDataLoading}
          failed={!!participationDataError}
        />
      }
    />
  );
};
export default DynamicDRepProfileCard;
