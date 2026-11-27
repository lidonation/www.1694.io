'use client';
import { useAccountFormDraft } from '@/hooks/useAccountFormDraft';
import React, { useEffect, useState } from 'react';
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
    setValue,
    register,
    handleSubmit,
    control,
    formState: { errors },
    reset,
    watch,
  } = useForm<InputType>({
    resolver: zodResolver(FormSchema),
    defaultValues: { postText: '' },
  });
  const [isLoading, setIsLoading] = useState(false);

  const mutation = usePostUpdateNoteMutation();
  const {
    wallet: { isDRep, dRepIdBech32, stakeKey, isConnected },
  } = useWallet();
  const { openModal } = useModals();
  const { addSuccessAlert, addErrorAlert } = useGlobalNotifications();

  useEffect(() => {
    if (initialValues) {
      setValue('postTitle', initialValues?.title);
      setValue('postTag', initialValues?.tag);
      setValue('postText', initialValues?.content);
      setValue('postVisibility', initialValues?.visibility);
    }
  }, [initialValues]);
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
    reset,
    initialValues,
  );

  return (
    <form
      className="mt-4 mb-48 rounded-3xl bg-slate-50 p-5 shadow-lg"
      onSubmit={handleSubmit(updateNote, onError)}
    >
      <UpdateNotePostForm
        register={register}
        control={control}
        errors={errors}
        createdAt={initialValues?.createdAt}
        isLoading={isLoading}
        isDisabled={!isConnected}
      />
    </form>
  );
};

export default UpdateNoteForm;
