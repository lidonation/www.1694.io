'use client';
import { useMarkWorkSaved } from '@/hooks/useUnsavedChanges';
import {
  useProfileDraft,
  useProfileDraftDocument,
} from '@/hooks/useProfileDraft';
import Image from 'next/image';
import React, { useEffect, useEffectEvent, useState } from 'react';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { SubmitHandler, useForm } from 'react-hook-form';
import { useGlobalNotifications } from '@/context/globalNotificationContext';
import ProfileSubmitArea from '../atoms/ProfileSubmitArea';
import MetadataEditor from '../atoms/MetadataEditor';
import MetadataViewer from '../atoms/MetadataViewer';
import Button from '../atoms/Button';
import SubmitMetadataModal from '../atoms/SubmitMetadataModal';
import { useRouter } from 'next/navigation';
import { profileMetadataIssues } from '@/lib/profileMetadataMerge';
import { getProfileLimits } from '@/lib/profileLimits';
import { draftOwner } from '@/lib/accountDrafts';
import { renderJSONLDToJSONArr } from '@/lib/metadataProcessor';
import CopyToClipboard from '../atoms/CopyToClipboard';
import { ProfileWorkflowStepKey } from '@/lib/enums';
import { useWallet } from '@/context/globalContext';
const FormSchema = z.object({
  metadata: z.string().optional(),
});
type InputType = z.infer<typeof FormSchema>;

const UpdateProfileStep4 = () => {
  const markWorkSaved = useMarkWorkSaved();
  const {
    user: {
      dRepClaimInfo: {
        dRepIDToClaimBech32,
        dRepToBeClaimedJsonLd,
        dRepToBeClaimedJsonLdHash,
      },
    },
    setUserInfo,
  } = useWallet();
  const draft = useProfileDraft(dRepIDToClaimBech32);
  const draftDocument = useProfileDraftDocument(
    draft.draft?.values,
    draft.draft?.sourceDocument,
  );
  // Review shows what would be published: the draft when there is one.
  const isDraft = !!draft.draft;
  const reviewed = isDraft ? draftDocument : dRepToBeClaimedJsonLd;
  const { handleSubmit, setValue } = useForm<InputType>({
    resolver: zodResolver(FormSchema),
  });
  const router = useRouter();
  const [canEdit, setCanEdit] = useState(false);
  const { addSuccessAlert } = useGlobalNotifications();
  const [isMetadataLoading, setIsMetadataLoading] = useState(false);
  const [validated, setValidated] = useState<unknown>(null);
  const [metadataError, setMetadataError] = useState<string | null>(null);
  const [metadata, setMetadata] = useState<any>(null);
  const [isSubmittingMetadata, setIsSubmittingMetadata] = useState(false);

  const updateProgress = useEffectEvent((status: 'pending' | 'active') =>
    setUserInfo({
      dRepClaimProgress: { [ProfileWorkflowStepKey.REVIEW]: status },
    }),
  );
  useEffect(() => {
    let current = true;
    const processMetadata = async () => {
      try {
        if (!reviewed) {
          updateProgress('pending');
          return;
        }
        setIsMetadataLoading(true);
        // Draft rules (no signing material, current limits) apply to what
        // would be published from this device, not to the published file.
        if (isDraft) {
          const limits = await getProfileLimits();
          if (!current) return;
          const issues = profileMetadataIssues(
            reviewed,
            limits,
            draftOwner()?.network ?? NaN,
          );
          if (issues.length)
            throw new Error(
              issues
                .map((issue) => `${issue.field}: ${issue.message}`)
                .join('; '),
            );
        }
        setValidated(reviewed);
        setMetadataError(null);
        const convertedMetadata = renderJSONLDToJSONArr(reviewed);
        setMetadata(reviewed);
        setValue('metadata', JSON.stringify(convertedMetadata));
        updateProgress('active');
        return;
      } catch (error) {
        if (!current) return;
        updateProgress('pending');
        setValidated(null);
        setMetadata(null);
        setMetadataError(
          error instanceof Error ? error.message : 'Metadata unprocessable',
        );
      } finally {
        if (current) setIsMetadataLoading(false);
      }
    };
    processMetadata();
    return () => {
      current = false;
    };
  }, [reviewed, isDraft, setValue]);

  const saveProfile: SubmitHandler<InputType> = () => {
    if (!reviewed || validated !== reviewed || metadataError) return;
    if (draft.draft) {
      setIsSubmittingMetadata(true);
      return;
    }
    markWorkSaved?.();
    router.push('/dreps/workflow/profile/success');
  };
  const onError = (err) => {
    console.log(err);
  };

  const handleSuccessfulSubmit = (hash?: string) => {
    addSuccessAlert(
      'Metadata updated successfully. It will probably take a few minutes to reflect',
    );
    void draft.retire();
    markWorkSaved?.();

    if (hash) {
      router.push(`/dreps/workflow/profile/success?hash=${hash}`);
    } else {
      router.push('/dreps/workflow/profile/success');
    }
  };

  return (
    <div className="flex w-full flex-col gap-5 px-10 py-5">
      <div className="flex flex-col gap-5">
        <h1 className="text-4xl font-bold text-zinc-800">Your metadata</h1>
        {dRepIDToClaimBech32 && (
          <div className="flex flex-row flex-wrap gap-1 lg:flex-nowrap">
            <CopyToClipboard
              text={dRepIDToClaimBech32}
              textStyles="w-full break-words text-slate-500 lg:w-fit"
            >
              <Image src="/svgs/copy.svg" width={20} height={20} alt="copy" />
            </CopyToClipboard>
          </div>
        )}
        <p className="text-base font-normal text-gray-800">
          Complete your profile by submitting your metadata. You can include
          extra fields. Fields outside the standard may not be shown by other
          tools.
        </p>
      </div>
      <div className="flex flex-col gap-5">
        <MetadataViewer
          metadata={metadata}
          metadataError={metadataError}
          isMetadataLoading={isMetadataLoading}
        />
        {draft.draft?.image && (
          <p className="text-sm text-gray-800">
            You chose a new picture. It stays on this device and is uploaded
            only when you publish.
          </p>
        )}
        <Button className="w-fit" handleClick={() => setCanEdit(true)}>
          Edit Metadata
        </Button>
      </div>
      <form id="profile_form" onSubmit={handleSubmit(saveProfile, onError)}>
        <div className="flex flex-col gap-1">
          {canEdit && (
            <MetadataEditor
              onClose={() => {
                setCanEdit(false);
              }}
              initialDocument={reviewed}
              onSuccessfulSubmit={() => undefined}
              drepId={dRepIDToClaimBech32}
              baseHash={dRepToBeClaimedJsonLdHash ?? null}
            />
          )}
          {isSubmittingMetadata && (
            <SubmitMetadataModal
              onClose={() => setIsSubmittingMetadata(false)}
              onSuccessfulSubmit={handleSuccessfulSubmit}
              metadataType="drepUpdate"
              drepId={dRepIDToClaimBech32}
            />
          )}
        </div>
        <ProfileSubmitArea
          isUpdate
          isDisabled={!reviewed || validated !== reviewed || !!metadataError}
        />
      </form>
    </div>
  );
};

export default UpdateProfileStep4;
