'use client';
import { useAccountFormDraft } from '@/hooks/useAccountFormDraft';
import React, { useState } from 'react';
import NewNotePostForm from '../molecules/NewNotePostForm';
import { addressHexToBech32 } from '@/lib/cardano/address';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { SubmitHandler, useForm } from 'react-hook-form';
import { useRouter } from 'next/navigation';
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

  const {
    wallet: { dRepIdBech32, stakeKey, isDRep, isConnected },
  } = useWallet();
  const { openModal } = useModals();
  const router = useRouter();
  const mutation = usePostNewNoteMutation();
  const { addSuccessAlert, addErrorAlert } = useGlobalNotifications();

  const saveNote: SubmitHandler<InputType> = async (data) => {
    try {
      if (!isDRep) {
        openModal(ModalType.DREP_ERROR);
        return;
      }
      setIsLoading(true);
      const stakeAddress = addressHexToBech32(stakeKey);
      const { postTag, postText, postTitle, postVisibility } = data;
      const newNote = {
        title: postTitle,
        tag: postTag,
        content: postText,
        visibility: postVisibility,
        stake_addr: stakeAddress,
        drep: dRepIdBech32,
      };
      const { noteAdded } = await mutation.mutateAsync({ note: newNote });
      clearDraft();
      router.push(`/dreps/workflow/notes/${noteAdded}/update`);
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
    `new-note:${dRepIdBech32 ?? ''}`,
    watch,
    reset,
  );

  return (
    <form
      className="mt-4 mb-48 rounded-3xl bg-slate-50 p-5 shadow-lg"
      onSubmit={handleSubmit(saveNote, onError)}
    >
      <NewNotePostForm
        register={register}
        control={control}
        errors={errors}
        isLoading={isLoading}
        isDisabled={!isConnected}
      />
    </form>
  );
};

export default NewNoteForm;
