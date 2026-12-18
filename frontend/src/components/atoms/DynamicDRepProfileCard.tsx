'use client';
import { useAuth } from '@/context/authContext';
import { PATHS } from '@/constants/paths';
import React, { useRef } from 'react';
import { useTranslations } from 'next-intl';
import {
  useCompleteDrepClaim,
  useSessionDrepClaim,
} from '@/hooks/useSessionDrepClaim';
import { Button } from '@/components/ui/Button';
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
  const { requestSignIn, isAuthenticated } = useAuth();
  const claimProfile = useCompleteDrepClaim();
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
  const claim = useSessionDrepClaim(
    canOwn && !loading && drep.retired === false,
    drep?.view || voterId,
  );
  const walletText = useTranslations('walletMenu');
  const claimText = useTranslations('claimEntry');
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
        offerOfflineClaim={canOwn && drep?.retired === false && !claim.matches}
        hideClaim={claim.matches}
        onRetry={ownership.retry}
        onEdit={handleEditProfile}
        editHref={editHref}
        settingsHref={
          canOwn ? PATHS.drepProfileSettings(drep?.view || voterId) : undefined
        }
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
      claimAction={
        claim.canClaim ? (
          <div className="flex min-w-0 flex-col items-start gap-2 lg:items-end lg:text-end">
            <Button
              data-profile-claim=""
              type="button"
              onClick={() => {
                if (!claim.drepId) return;
                if (!isAuthenticated)
                  requestSignIn({ kind: 'link-drep', drepId: claim.drepId });
                else claimProfile.mutate(claim.drepId);
              }}
              pending={claimProfile.isPending}
            >
              {walletText('claimProfile')}
            </Button>
            <p className="type-caption text-text-secondary">
              {claimText('linkExplanation')}
            </p>
          </div>
        ) : claim.matches ? (
          false
        ) : undefined
      }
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
