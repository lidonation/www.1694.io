'use client';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { sessionGeneration } from '@/auth/sessionState';
import { useNoteDraft } from '@/hooks/useNoteDraft';
import { NoteDraftStatus } from '@/components/dreps/notes/NoteDraftStatus';
import React, { useEffect, useState, useMemo, useRef } from 'react';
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
    getValues,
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
  const generation = useRef(sessionGeneration());
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const current = () =>
    mounted.current && generation.current === sessionGeneration();
  const version = useRef<number>(initialValues?.version);
  const publishedVersion = useRef<number>(initialValues?.version);
  const mutation = usePostUpdateNoteMutation();
  const {
    wallet: { isDRep, isConnected, dRepIdBech32 },
  } = useWallet();
  const { openModal } = useModals();
  const { addSuccessAlert, addErrorAlert } = useGlobalNotifications();

  const seed = useMemo(
    () =>
      initialValues
        ? {
            postTitle: initialValues.title ?? '',
            postTag: initialValues.tag ?? [],
            postText: initialValues.content ?? '',
            postVisibility: initialValues.visibility ?? '',
            links: initialValues.links ?? [],
            uploads: initialValues.uploads ?? [],
          }
        : null,
    [initialValues],
  );
  const draft = useNoteDraft({
    drepId: initialValues?.author?.voterId || dRepIdBech32 || '',
    noteId: String(noteId),
    form: { watch, reset, getValues },
    seed,
    baseVersion: () => version.current ?? null,
  });
  const { restoredBaseVersion } = draft;
  useEffect(() => {
    if (restoredBaseVersion !== null) version.current = restoredBaseVersion;
  }, [restoredBaseVersion]);
  const { markSaved } = useUnsavedChanges({
    dirty: isDirty,
    noteDraft: draft.leaveDetails,
  });

  useEffect(() => {
    if (initialValues) {
      version.current = initialValues.version;
      publishedVersion.current = initialValues.version;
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
      const { postTag, postText, postTitle, postVisibility } = data;
      const updatedNote = {
        title: postTitle,
        tag: postTag ?? [],
        content: postText,
        visibility: postVisibility,
        version: version.current,
      };
      const saved = await mutation.mutateAsync({
        noteId: noteId,
        note: updatedNote,
      });
      if (!current()) return;
      version.current = saved.version;
      publishedVersion.current = saved.version;

      markSaved();
      reset(data);
      await draft.clear();
      addSuccessAlert('Note Updated Successfully!');
      setIsLoading(false);
    } catch (error) {
      if (!current()) return;
      addErrorAlert(error?.response?.data?.message || 'Error updating note');
      console.log(error);
      setIsLoading(false);
    }
  };
  const onError = (err) => {
    console.log(err);
  };

  return (
    <form
      className="mt-4 mb-48 rounded-3xl bg-slate-50 p-5 shadow-lg"
      onSubmit={(event) => void handleSubmit(updateNote, onError)(event)}
    >
      <fieldset
        disabled={isLoading || !initialValues || !draft.ready}
        className="min-w-0"
      >
        <UpdateNotePostForm
          register={register}
          control={control}
          errors={errors}
          createdAt={initialValues?.createdAt}
          isLoading={isLoading}
          isDisabled={!isConnected}
          draftStatus={
            <NoteDraftStatus
              edit
              restoredAt={draft.restoredAt}
              state={draft.state}
              onDiscard={async () => {
                const removed = await draft.discard();
                if (removed) version.current = publishedVersion.current;
                return removed;
              }}
            />
          }
        />
      </fieldset>
    </form>
  );
};

export default UpdateNoteForm;
