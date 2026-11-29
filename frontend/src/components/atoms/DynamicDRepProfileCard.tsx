'use client';
import { useTranslations } from 'next-intl';
import {
  useProfileDraft,
  useProfileDraftDocument,
} from '@/hooks/useProfileDraft';
import { useAuth } from '@/context/authContext';
import { useRouter } from '@/navigation';
import { PATHS } from '@/constants/paths';
import React, { useEffect, useEffectEvent, useState } from 'react';
import { compareDRepIDs } from '@/lib';
import { useGlobalNotifications } from '@/context/globalNotificationContext';
import { renderJSONLDToJSONArr } from '@/lib/metadataProcessor';
import { Button } from '@/components/ui/Button';
import MetadataEditor from './MetadataEditor';
import SubmitMetadataModal from './SubmitMetadataModal';
import { OwnershipBand } from '@/components/ownership/OwnershipBand';
import { useProfileOwnership } from '@/hooks/useProfileOwnership';
import { useGetDRepMetadataQuery } from '@/hooks/useGetDRepMetadataQuery';
import { useGetAdaHolderCurrentDelegationQuery } from '@/hooks/useGetAdaHolderCurrentDelegationQuery';
import { useDelegateTodRep } from '@/hooks/useDelegateToDRep';
import { SingleDRep } from '../../../types/api';
import { ModalType, useModals, useWallet } from '@/context/globalContext';
import { ProfileParticipation } from './ProfileParticipation';
import { useGetDRepParticipationQuery } from '@/hooks/useGetDRepParticipationQuery';
import {
  DRepProfile,
  ProfileChainLoading,
} from '@/components/profiles/DRepProfile';
import {
  profileKind,
  profileMetadataState,
} from '@/components/profiles/profileStates';
interface DynamicDRepProfileCardProps {
  drep: SingleDRep;
  voterId: string;
  loading: boolean;
}
const DynamicDRepProfileCard: React.FC<DynamicDRepProfileCardProps> = ({
  drep,
  voterId,
  loading,
}) => {
  const t = useTranslations('profileStates');
  const { requestSignIn, pendingIntent, takeIntent } = useAuth();
  const router = useRouter();
  const {
    wallet: { stakeKey, isConnected },
    setUserInfo,
  } = useWallet();
  const { openModal } = useModals();
  const { addSuccessAlert, addErrorAlert } = useGlobalNotifications();
  const { delegate, isDelegating } = useDelegateTodRep();
  const [canEdit, setCanEdit] = useState(false);
  const [editorMetadata, setEditorMetadata] = useState<ReturnType<
    typeof renderJSONLDToJSONArr
  > | null>(null);
  const [editorFailed, setEditorFailed] = useState(false);
  const automatic = profileKind(drep) === 'automatic';
  const [isSubmittingMetadata, setIsSubmittingMetadata] = useState(false);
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

  const isDelegated =
    !isCurrentDelegationError &&
    !isCurrentDelegationLoading &&
    !!currentDelegation?.drep_view &&
    compareDRepIDs(drep?.view, currentDelegation.drep_view);
  const isClaimed =
    drep?.type === 'scripted' ||
    drep?.type === 'voting_option' ||
    drep?.drep_id;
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
  const isOwner = canOwn && ownership.state === 'owner-claimed';
  const draft = useProfileDraft(isOwner ? drep?.view : null);
  const draftDocument = useProfileDraftDocument(draft.draft?.values);

  const activeMetadata = drep?.metadata?.json_metadata ?? metadata;

  const metadataState = profileMetadataState({
    metadata: activeMetadata,
    loading: isMetadataLoading && activeMetadata == null,
    error: activeMetadata == null ? metadataError : null,
  });
  const openMetadataEditor = () => {
    if (!isOwner) return;
    try {
      if (draftDocument) {
        setEditorMetadata(renderJSONLDToJSONArr(draftDocument));
      } else {
        if (!['present', 'absent'].includes(metadataState.kind))
          throw new Error('Details unavailable');
        setEditorMetadata(
          activeMetadata ? renderJSONLDToJSONArr(activeMetadata) : null,
        );
      }
      setCanEdit(true);
      setEditorFailed(false);
    } catch {
      setEditorFailed(true);
    }
  };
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

  const ownerContent = (
    <>
      <OwnershipBand
        {...ownership}
        drepId={drep?.view || voterId}
        onSignIn={() =>
          requestSignIn({ kind: 'claim', drepId: drep?.view || voterId })
        }
        onRetry={ownership.retry}
        onEdit={handleEditProfile}
      />
      {isClaimed && isOwner && (
        <>
          {canEdit && (
            <MetadataEditor
              onClose={() => setCanEdit(false)}
              initialMetadata={editorMetadata}
              onSuccessfulSubmit={() => setIsSubmittingMetadata(true)}
              drepId={drep?.view}
              baseHash={drep?.metadata?.hash ?? null}
            />
          )}
          {isSubmittingMetadata && (
            <SubmitMetadataModal
              onClose={() => setIsSubmittingMetadata(false)}
              onSuccessfulSubmit={() => {
                addSuccessAlert(
                  'Metadata updated successfully. It will probably take few minutes to reflect',
                );
                void draft.retire();
              }}
              metadataType="drepUpdate"
              drepId={drep?.view}
            />
          )}
          <Button
            onClick={
              isConnected
                ? openMetadataEditor
                : () => openModal(ModalType.LOGIN)
            }
          >
            {isConnected ? 'Edit Metadata' : 'Login to update'}
          </Button>
          {editorFailed && <p>{t('editorFailed')}</p>}
          {draft.draft && !isSubmittingMetadata && (
            <div className="flex min-w-0 flex-col gap-3">
              <p>Unsaved Changes</p>
              <p>
                Your changes are saved locally. Publish them when you are ready.
              </p>
              <Button onClick={() => setIsSubmittingMetadata(true)}>
                Submit Changes
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  void draft.retire().then((retired) => {
                    if (retired) window.location.reload();
                    else addErrorAlert('The draft could not be discarded.');
                  });
                }}
              >
                Discard Changes
              </Button>
            </div>
          )}
        </>
      )}
    </>
  );
  if (loading) return <ProfileChainLoading />;
  return (
    <DRepProfile
      drep={drep}
      metadataState={metadataState}
      onRetryMetadata={() => {
        void refetchMetadata();
      }}
      onDelegate={handleDelegate}
      delegating={!!isDelegating}
      isDelegated={isDelegated}
      ownerContent={ownerContent}
      participationData={participationData}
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
