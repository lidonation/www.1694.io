'use client';
import {
  useMarkUnsavedOnChange,
  useProfileDraft,
  useProfileFormPicture,
} from '@/hooks/useProfileDraft';
import { profileRequestMessage } from '@/services/profileRequestMessage';
import { useAccountFormDraft } from '@/hooks/useAccountFormDraft';
import React, { useEffect, useMemo } from 'react';
import { addressHexToBech32 } from '@/lib/cardano/address';
import {
  profileFormResolver,
  type ProfileFormInput,
} from '@/lib/profileLimits';
import { SubmitHandler, useForm } from 'react-hook-form';
import { useRouter } from 'next/navigation';
import NewProfileForm from '../molecules/NewProfileForm';
import { usePostNewDrepMutation } from '@/hooks/usePostNewDRepMutation';
import { useGlobalNotifications } from '@/context/globalNotificationContext';
import { convertDrepPhraseToCIP105, setItemToLocalStorage } from '@/lib';
import { profileValuesFromMetadata } from '@/lib/metadataProcessor';
import {
  PROFILE_DRAFT_SAVE_FAILED,
  downloadProfileDraft,
} from '@/lib/profileDraft';
import {
  hasProfileChanges,
  profileFormDraft,
  profileFormRestore,
} from '@/lib/profileForm';
import ProfileDraftStatus from '../atoms/ProfileDraftStatus';
import CopyToClipboard from '../atoms/CopyToClipboard';
import { Typography } from '@mui/material';
import { drepInput } from '@/models/drep';
import { ProfileWorkflowStepKey } from '@/lib/enums';
import { ModalType, useModals, useWallet } from '@/context/globalContext';
import { useQueryClient } from '@tanstack/react-query';
import { QUERY_KEYS } from '@/constants/queryKeys';

type InputType = ProfileFormInput;

const NewProfile = () => {
  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
    setValue,
    getValues,
    reset,
    watch,
  } = useForm<InputType>({
    resolver: profileFormResolver,
  });
  const queryClient = useQueryClient();
  const {
    wallet: { address, stakeKey, dRepIdBech32, isConnected },
    user: {
      dRepClaimInfo: {
        isCurrentOwnerOfDRepToClaim,
        dRepIDToClaimBech32,
        isDRepTobeClaimedRegistered,
        dRepToBeClaimedJsonLd,
        dRepToBeClaimedJsonLdHash,
        isFetchingMetadataForClaim,
      },
    },
    loginSignTransaction,
    setUserInfo,
  } = useWallet();
  const draft = useProfileDraft(dRepIDToClaimBech32);
  const { ready: draftReady, markUnsaved, markUnchanged } = draft;
  const published = useMemo(
    () => profileValuesFromMetadata(dRepToBeClaimedJsonLd),
    [dRepToBeClaimedJsonLd],
  );
  const currentProfileUrl = useProfileFormPicture(
    draft.draft,
    published,
    draftReady && !!(dRepToBeClaimedJsonLd || draft.draft),
  );
  const { openModal, closeModal } = useModals();
  const { addSuccessAlert, addErrorAlert } = useGlobalNotifications();
  const router = useRouter();
  const newDRepMutation = usePostNewDrepMutation();

  useEffect(() => {
    if (!draftReady) return;
    const stored = draft.draft;
    if (!dRepToBeClaimedJsonLd && !stored) return;
    const { fields, profileUrl } = profileFormRestore(
      stored,
      published,
      address,
    );
    for (const [name, value] of Object.entries(fields))
      setValue(name as keyof typeof fields, value);
    setValue('profileUrl', profileUrl);
    return () => reset();
  }, [dRepToBeClaimedJsonLd, draftReady]);

  useMarkUnsavedOnChange(watch, markUnsaved);

  const draftContent = (data: InputType) =>
    profileFormDraft(draft.draft?.values ?? published, data);

  const renderModal = () => {
    switch (true) {
      //case where the user tries to claim a retired or unknown DRep
      case !isDRepTobeClaimedRegistered && !isCurrentOwnerOfDRepToClaim:
        openModal(ModalType.ACTION, {
          title: 'Invalid DRep Claim',
          severity: 'error',
          children: (
            <Typography
              variant="subtitle2"
              className="text-center font-semibold text-gray-700"
              data-testid="invalid-drep-claim"
            >
              The DRep Profile you are trying to claim is either not registered
              or most likely retired.
            </Typography>
          ),
          actionButtons: [],
          handleClose: () => closeModal(ModalType.ACTION),
        });
        return true;

      //case where the user tries to claim a DRep that is already registered but doesn't match the user's DRep ID
      case isDRepTobeClaimedRegistered && !isCurrentOwnerOfDRepToClaim:
        openModal(ModalType.ACTION, {
          title: 'DRep Claim Mismatch',
          severity: 'warning',
          children: (
            <Typography
              variant="subtitle2"
              className="text-center font-semibold text-gray-700"
              data-testid="invalid-drep-claim"
            >
              The DRep Profile you are trying to claim seems to not match the
              identity of the DRep you are currently logged in with via wallet.
              <br />
              <span>
                Note that you may still proceed with this workflow but you will
                be required to prove that the DRep you are trying to claim is
                yours.
              </span>
            </Typography>
          ),
          actionButtons: [
            {
              label: 'Proceed',
              handleClick: () => {
                saveProfile(getValues());
                closeModal(ModalType.ACTION);
              },
            },
            {
              label: 'Cancel',
              handleClick: () => {
                closeModal(ModalType.ACTION);
              },
            },
          ],
          handleClose: () => closeModal(ModalType.ACTION),
        });
        return true;
      default:
        return false;
    }
  };

  const handleSubmitForm = () => {
    const modalShown = renderModal();
    if (!modalShown) {
      saveProfile(getValues());
    }
  };

  const saveProfile: SubmitHandler<InputType> = async (data) => {
    try {
      const content = draftContent(data);
      if (!draft.draft && !hasProfileChanges(content, published))
        markUnchanged();
      else if (
        !(await draft.save({
          ...content,
          baseHash: draft.draft?.baseHash ?? dRepToBeClaimedJsonLdHash ?? null,
        }))
      ) {
        addErrorAlert(PROFILE_DRAFT_SAVE_FAILED);
        return;
      }
      //we are confident that the DRep being claimed is the same as the user's DRep ID
      if (isCurrentOwnerOfDRepToClaim) {
        const signatureResult = await loginSignTransaction(
          dRepIDToClaimBech32,
          [{ type: 'drep', value: dRepIDToClaimBech32 }],
        );
        if (!signatureResult?.signature || !signatureResult?.key) {
          throw new Error('Failed to get signature');
        }
        const { signature, key } = signatureResult;
        const stakeAddress = addressHexToBech32(stakeKey);
        const formData: drepInput = {
          signatures: [{ signature, key, type: 'drep' }],
          stake_addr: stakeAddress,
          voter_id: convertDrepPhraseToCIP105(dRepIdBech32),
          drep_bech32: convertDrepPhraseToCIP105(dRepIDToClaimBech32),
        };
        const res = await newDRepMutation.mutateAsync({
          drep: formData as any,
        });
        const { token } = res;
        setItemToLocalStorage('token_1694', token);
      }
      addSuccessAlert(
        !isCurrentOwnerOfDRepToClaim
          ? 'Profile saved locally!'
          : 'DRep Profile created successfully!',
      );
      setUserInfo({
        dRepClaimProgress: {
          [ProfileWorkflowStepKey.PROFILE]: 'success',
          [ProfileWorkflowStepKey.SIGNATURES]: 'active',
          currentRegistrationStep: 2,
        },
      });
      // The saved metadata draft now carries this work; the typed copy is obsolete.
      clearDraft();
      queryClient.invalidateQueries({
        queryKey: [QUERY_KEYS.getVoterClaimedProfilesKey],
      });
      router.push(`/dreps/workflow/profile/update/step2`);
    } catch (error) {
      addErrorAlert(
        profileRequestMessage(error, 'Error Creating DRep Profile!'),
      );
      console.log(error);
    }
  };
  const onError = (err: any) => {
    console.log(err);
  };
  const clearDraft = useAccountFormDraft(
    `new-profile:${dRepIDToClaimBech32 ?? ''}`,
    watch,
    reset,
    // Re-applied after the form is filled, so typed work stays on top.
    draftReady && dRepToBeClaimedJsonLd,
  );

  return (
    <div className="flex w-full flex-col gap-5 p-10">
      <div className="flex flex-col gap-5">
        <h1 className="text-4xl font-bold text-zinc-800">
          Create Your DRep Campaign
        </h1>
        {dRepIDToClaimBech32 && (
          <div className="flex flex-row flex-wrap gap-1 lg:flex-nowrap">
            <CopyToClipboard
              text={dRepIDToClaimBech32}
              textStyles="text-slate-500"
            >
              <img src="/svgs/copy.svg" alt="copy" />
            </CopyToClipboard>
          </div>
        )}
        <p className="text-base font-normal text-gray-800">
          Completing your profile will update your cip 119 on-chain DRep
          metadata.
        </p>
        <ProfileDraftStatus
          state={draft.state}
          savedAt={draft.savedAt}
          onDownload={() =>
            downloadProfileDraft(draftContent(getValues()).values)
          }
        />
      </div>
      <form
        onSubmit={handleSubmit(handleSubmitForm, onError)}
        encType="multipart/form-data"
      >
        <NewProfileForm
          register={register}
          control={control}
          errors={errors}
          setProfileUrl={(name, value) => {
            setValue(name, value);
            markUnsaved();
          }}
          currentProfileUrl={currentProfileUrl}
          isDisabled={!isConnected || isFetchingMetadataForClaim}
        />
      </form>
    </div>
  );
};

export default NewProfile;
