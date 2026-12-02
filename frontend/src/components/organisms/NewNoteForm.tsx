'use client';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { useAccountFormDraft } from '@/hooks/useAccountFormDraft';
import React, { useState, useCallback, useRef } from 'react';
import NewNotePostForm from '../molecules/NewNotePostForm';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { SubmitHandler, useForm } from 'react-hook-form';
import { useRouter, useSearchParams } from 'next/navigation';
import { useProfileOwnership } from '@/hooks/useProfileOwnership';
import { useTranslations } from 'next-intl';
import { PATHS } from '@/constants/paths';
import { usePostNewNoteMutation } from '@/hooks/usePostNewNoteMutation';
import { useGlobalNotifications } from '@/context/globalNotificationContext';
import { useWallet, ModalType, useModals } from '@/context/globalContext';
const FormSchema = z.object({
  postTitle: z
    .string()
    .min(3, "Title can't be less than 3 chars")
    .max(255, "Title can't be more than 255 chars"),
  postTag: z.array(z.string()).optional(),
  postText: z.string().min(10, "Content can't be less than 10 chars"),
  postVisibility: z.string().min(1, "Visibility status can't be empty"),
});

type InputType = z.infer<typeof FormSchema>;

const NewNoteForm = () => {
  const {
    wallet: { dRepIdBech32 },
  } = useWallet();
  const requestedProfile = useSearchParams().get('drep');
  const targetId = requestedProfile || dRepIdBech32 || '';
  return (
    <NoteFormForTarget
      key={targetId}
      targetId={targetId}
      requiresOwnership={!!requestedProfile}
    />
  );
};

function NoteFormForTarget({
  targetId,
  requiresOwnership,
}: {
  targetId: string;
  requiresOwnership: boolean;
}) {
  const t = useTranslations('walletMenu');
  const ownership = useProfileOwnership(requiresOwnership ? targetId : '');
  const targetAllowed =
    !requiresOwnership || ownership.state === 'owner-claimed';
  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isDirty },
    reset,
    watch,
  } = useForm<InputType>({
    resolver: zodResolver(FormSchema),
    defaultValues: {
      postTitle: '',
      postTag: [],
      postText: '',
      postVisibility: '',
    },
  });
  const [isLoading, setIsLoading] = useState(false);
  const publishRequest = useRef<{ snapshot: string; key: string } | null>(null);
  const { markSaved } = useUnsavedChanges({ dirty: isDirty });
  const restoreDraft = useCallback(
    (values: InputType) => reset(values, { keepDefaultValues: true }),
    [reset],
  );

  const {
    wallet: { isDRep, isConnected },
  } = useWallet();
  const { openModal } = useModals();
  const router = useRouter();
  const mutation = usePostNewNoteMutation();
  const { addSuccessAlert, addErrorAlert } = useGlobalNotifications();

  const saveNote: SubmitHandler<InputType> = async (data) => {
    try {
      if (!targetAllowed || !isConnected) return;
      if (!isDRep && !requiresOwnership) {
        openModal(ModalType.DREP_ERROR);
        return;
      }
      setIsLoading(true);
      const { postTag, postText, postTitle, postVisibility } = data;
      const newNote = {
        title: postTitle,
        tag: postTag,
        content: postText,
        visibility: postVisibility,
      };
      const snapshot = JSON.stringify(newNote);
      if (publishRequest.current?.snapshot !== snapshot) {
        publishRequest.current = { snapshot, key: crypto.randomUUID() };
      }
      const { noteAdded } = await mutation.mutateAsync({
        note: { ...newNote, idempotencyKey: publishRequest.current.key },
      });
      publishRequest.current = null;
      markSaved();
      reset(data);
      clearDraft();
      router.push(PATHS.editNote(noteAdded));
      addSuccessAlert('Note Created Successfully!');
      setIsLoading(false);
    } catch (error) {
      addErrorAlert(
        String(error?.response?.data?.message) || 'Note Creation Failed!',
      );
      console.log(error);
      setIsLoading(false);
    }
  };

  const onError = (err) => {
    console.log(err);
  };

  const clearDraft = useAccountFormDraft(
    `new-note:${targetId}`,
    watch,
    restoreDraft,
  );

  return (
    <form
      className="mt-4 mb-48 rounded-3xl bg-slate-50 p-5 shadow-lg"
      onSubmit={(event) => void handleSubmit(saveNote, onError)(event)}
    >
      {requiresOwnership && !targetAllowed && (
        <p role="status" className="type-body-small text-text-secondary">
          {t('noteOwnership')}
        </p>
      )}
      <fieldset disabled={isLoading} className="min-w-0">
        <NewNotePostForm
          register={register}
          control={control}
          errors={errors}
          isLoading={isLoading}
          isDisabled={!isConnected || !targetAllowed}
        />
      </fieldset>
    </form>
  );
}

export default NewNoteForm;
