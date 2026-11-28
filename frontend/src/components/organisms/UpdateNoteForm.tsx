'use client';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { useAccountFormDraft } from '@/hooks/useAccountFormDraft';
import React, { useEffect, useState, useCallback } from 'react';
import { addressHexToBech32 } from '@/lib/cardano/address';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { SubmitHandler, useForm } from 'react-hook-form';
import UpdateNotePostForm from '../molecules/UpdateNotePostForm';
import { usePostUpdateNoteMutation } from '@/hooks/usePostUpdateNoteMutation';
import { useGlobalNotifications } from '@/context/globalNotificationContext';
import { useWallet, ModalType, useModals } from '@/context/globalContext';

const FormSchema = z.object({
  postTitle: z
    .string()
    .min(3, "Title can't be less than 3 chars")
    .max(255, "Title can't be more than 255 chars"),
  postTag: z.array(z.string()).nullable().optional(),
  postText: z.string().min(10, "Content can't be less than 10 chars"),
  postVisibility: z.string().min(1, "Visibilty status can't be empty"),
});
type InputType = z.infer<typeof FormSchema>;

const UpdateNoteForm = ({ noteId, initialValues }) => {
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
  const { markSaved } = useUnsavedChanges({ dirty: isDirty });
  const restoreDraft = useCallback(
    (values: InputType) => reset(values, { keepDefaultValues: true }),
    [reset],
  );

  const mutation = usePostUpdateNoteMutation();
  const {
    wallet: { isDRep, dRepIdBech32, stakeKey, isConnected },
  } = useWallet();
  const { openModal } = useModals();
  const { addSuccessAlert, addErrorAlert } = useGlobalNotifications();

  useEffect(() => {
    if (initialValues) {
      reset({
        postTitle: initialValues.title ?? '',
        postTag: initialValues.tag ?? [],
        postText: initialValues.content ?? '',
        postVisibility: initialValues.visibility ?? '',
      });
    }
  }, [initialValues, reset]);
  const updateNote: SubmitHandler<InputType> = async (data) => {
    try {
      if (!isDRep) {
        openModal(ModalType.DREP_ERROR);
        return;
      }
      setIsLoading(true);
      const stakeAddress = addressHexToBech32(stakeKey);
      const { postTag, postText, postTitle, postVisibility } = data;
      const updatedNote = {
        title: postTitle,
        tag: postTag,
        content: postText,
        visibility: postVisibility,
        stake_addr: stakeAddress,
        drep: dRepIdBech32,
      };
      await mutation.mutateAsync({ noteId: noteId, note: updatedNote });

      markSaved();
      reset(data);
      clearDraft();
      addSuccessAlert('Note Updated Successfully!');
      setIsLoading(false);
    } catch (error) {
      addErrorAlert('Error updating note');
      console.log(error);
      setIsLoading(false);
    }
  };
  const onError = (err) => {
    console.log(err);
  };

  const clearDraft = useAccountFormDraft(
    `note:${noteId}`,
    watch,
    restoreDraft,
    initialValues,
  );

  return (
    <form
      className="mt-4 mb-48 rounded-3xl bg-slate-50 p-5 shadow-lg"
      onSubmit={handleSubmit(updateNote, onError)}
    >
      <fieldset disabled={isLoading || !initialValues} className="min-w-0">
        <UpdateNotePostForm
          register={register}
          control={control}
          errors={errors}
          createdAt={initialValues?.createdAt}
          isLoading={isLoading}
          isDisabled={!isConnected}
        />
      </fieldset>
    </form>
  );
};

export default UpdateNoteForm;
