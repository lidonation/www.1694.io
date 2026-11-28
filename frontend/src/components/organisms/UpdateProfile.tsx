'use client';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { useAccountFormDraft } from '@/hooks/useAccountFormDraft';
import {
  useMarkUnsavedOnChange,
  useProfileDraft,
  useProfileFormPicture,
} from '@/hooks/useProfileDraft';
import React, { useEffect, useMemo } from 'react';
import {
  profileFormResolver,
  type ProfileFormInput,
} from '@/lib/profileLimits';
import { SubmitHandler, useForm } from 'react-hook-form';
import UpdateProfileForm from '../molecules/UpdateProfileForm';
import { useGlobalNotifications } from '@/context/globalNotificationContext';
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
import { ProfileWorkflowStepKey } from '@/lib/enums';
import { useWallet } from '@/context/globalContext';
type InputType = ProfileFormInput;

const UpdateProfile = () => {
  const t = useTranslations('walletMenu');
  const {
    user: { dRepClaimInfo },
    setUserInfo,
  } = useWallet();
  if (!dRepClaimInfo.dRepIDToClaimBech32)
    return (
      <p role="status" className="p-5">
        {t('chooseEditProfile')}
      </p>
    );
  if (dRepClaimInfo.metadataLoadFailed)
    return (
      <div className="p-5">
        <p role="status">{t('editLoadError')}</p>
        <Button
          onClick={() =>
            setUserInfo({
              dRepClaimInfo: {
                dRepIDToClaimBech32: dRepClaimInfo.dRepIDToClaimBech32,
                isCurrentlyClaiming: 'yes',
              },
            })
          }
        >
          {t('retry')}
        </Button>
      </div>
    );
  if (
    !dRepClaimInfo.hasLoadedClaimMetadata ||
    dRepClaimInfo.isFetchingMetadataForClaim
  )
    return (
      <p role="status" className="p-5">
        {t('editLoading')}
      </p>
    );
  return <ProfileEditForm key={dRepClaimInfo.dRepIDToClaimBech32} />;
};

const ProfileEditForm = () => {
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
  const {
    user: {
      dRepClaimInfo: {
        dRepToBeClaimedJsonLd,
        dRepToBeClaimedJsonLdHash,
        dRepIDToClaimBech32,
      },
    },
    setUserInfo,
    wallet: { address },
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
  const { addErrorAlert } = useGlobalNotifications();

  useEffect(() => {
    if (!draftReady) return;
    const stored = draft.draft;
    if (dRepToBeClaimedJsonLd || stored) {
      const restored = profileFormRestore(stored, published, address);
      for (const [name, value] of Object.entries(restored.fields))
        setValue(name as keyof typeof restored.fields, value);
      setValue('profileUrl', restored.profileUrl);
    }
    setUserInfo({
      dRepClaimProgress: {
        [ProfileWorkflowStepKey.PROFILE]: getValues('profileName')
          ? 'update'
          : 'active',
      },
    });
    return () => {
      setUserInfo({
        dRepClaimProgress: {
          [ProfileWorkflowStepKey.PROFILE]: 'success',
        },
      });
    };
  }, [dRepToBeClaimedJsonLd, draftReady]);

  useMarkUnsavedOnChange(watch, markUnsaved);

  const draftContent = (data: InputType) =>
    profileFormDraft(draft.draft?.values ?? published, data);

  const saveProfile: SubmitHandler<InputType> = async (data) => {
    const content = draftContent(data);
    if (!draft.draft && !hasProfileChanges(content, published)) {
      // Nothing differs from the published profile: there is nothing to keep.
      markUnchanged();
      clearDraft();
      return;
    }
    const saved = await draft.save({
      ...content,
      baseHash: draft.draft?.baseHash ?? dRepToBeClaimedJsonLdHash ?? null,
    });
    // The saved draft now carries this work; the typed copy is obsolete.
    if (saved) clearDraft();
    else addErrorAlert(PROFILE_DRAFT_SAVE_FAILED);
  };
  const clearDraft = useAccountFormDraft(
    `update-profile:${dRepIDToClaimBech32 ?? ''}`,
    watch,
    reset,
    // Re-applied after the form is filled, so typed work stays on top.
    draftReady && dRepToBeClaimedJsonLd,
  );

  return (
    <div className="flex w-full flex-col gap-5 px-10 py-5">
      <div className="flex flex-col gap-5">
        <h1 className="text-4xl font-bold text-zinc-800">
          Update your Profile
        </h1>
        {dRepIDToClaimBech32 && (
          <div className="flex flex-row flex-wrap gap-1 lg:flex-nowrap">
            <CopyToClipboard
              text={dRepIDToClaimBech32}
              textStyles="w-full break-words text-slate-500 lg:w-fit"
            >
              <img src="/svgs/copy.svg" alt="copy" />
            </CopyToClipboard>
          </div>
        )}
        <p className="text-base font-normal text-gray-800">
          Updating your profile is not mandatory, unless you want to become a
          DRep.
        </p>
        <ProfileDraftStatus
          state={draft.state}
          savedAt={draft.savedAt}
          onDownload={() =>
            downloadProfileDraft(draftContent(getValues()).values)
          }
        />
      </div>
      <form id="profile_form" onSubmit={handleSubmit(saveProfile)}>
        <UpdateProfileForm
          register={register}
          control={control}
          errors={errors}
          setProfileUrl={(name, value) => {
            setValue(name, value);
            markUnsaved();
          }}
          currentProfileUrl={currentProfileUrl}
        />
      </form>
    </div>
  );
};

export default UpdateProfile;
