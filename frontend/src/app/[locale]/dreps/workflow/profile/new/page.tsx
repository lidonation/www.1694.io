'use client';
import { PATHS } from '@/constants/paths';
import NewProfile from '@/components/organisms/NewProfile';
import { ModalType, useModals, useWallet } from '@/context/globalContext';
import { useProfileOwnership } from '@/hooks/useProfileOwnership';
import { OwnershipBand } from '@/components/ownership/OwnershipBand';
import { ProfileWorkflowStepKey } from '@/lib/enums';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import React, { useEffect, useEffectEvent } from 'react';

const Page = () => {
  const { setUserInfo } = useWallet();
  const { openModal, closeModal } = useModals();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const drepId = params.get('drep') || '';
  const ownership = useProfileOwnership(drepId);

  const prepareClaim = useEffectEvent(() => {
    if (
      params.has('drep') &&
      params.get('drep') !== '' &&
      params.get('drep') !== null
    ) {
      setUserInfo({
        dRepClaimInfo: {
          dRepIDToClaimBech32: params.get('drep'),
          isCurrentOwnerOfDRepToClaim: false,
        },
      });
    } else {
      openModal(ModalType.ACTION, {
        title: 'Unidentifiable DRep ID',
        severity: 'error',
        hideCloseButton: true,
        children:
          'It seems there is an issue with the DRep ID you are trying to claim. Try selecting one from the DRep list.',
        actionButtons: [
          {
            label: 'Go to DRep List',
            handleClick: () => {
              closeModal(ModalType.ACTION);
              router.push('/dreps/list');
              setUserInfo({
                dRepClaimInfo: {
                  dRepIDToClaimBech32: null,
                },
              });
            },
          },
        ],
        handleClose: () => {
          router.push('/dreps/list');
          closeModal(ModalType.ACTION);
          setUserInfo({
            dRepClaimInfo: {
              dRepIDToClaimBech32: null,
            },
          });
        },
      });
    }
  });
  useEffect(() => {
    prepareClaim();
  }, [drepId, pathname]);

  const resolveClaim = useEffectEvent(() => {
    if (!drepId) return;
    if (!ownership.isOwner) {
      setUserInfo({
        dRepClaimInfo: {
          dRepIDToClaimBech32: drepId,
          isCurrentOwnerOfDRepToClaim: false,
        },
      });
      return;
    }
    setUserInfo({
      dRepClaimInfo: {
        dRepIDToClaimBech32: drepId,
        isCurrentOwnerOfDRepToClaim: true,
      },
      dRepClaimProgress: {
        [ProfileWorkflowStepKey.PROFILE]:
          ownership.state === 'owner-claimed' ? 'update' : 'active',
      },
    });
    if (ownership.state === 'owner-claimed')
      router.replace(PATHS.editDrepProfile);
  });
  useEffect(() => {
    resolveClaim();
  }, [ownership.state, drepId]);

  if (ownership.state === 'owner-unclaimed') return <NewProfile />;
  return (
    <OwnershipBand
      {...ownership}
      drepId={drepId}
      onSignIn={() => openModal(ModalType.LOGIN)}
      onRetry={ownership.retry}
    />
  );
};

export default Page;
