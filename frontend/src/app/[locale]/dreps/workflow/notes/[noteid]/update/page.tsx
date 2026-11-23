'use client';
import BreadCrumbs from '@/components/molecules/BreadCrumbs';
import ViewDraftsButton from '@/components/molecules/ViewDraftsButton';
import UpdateNoteForm from '@/components/organisms/UpdateNoteForm';
import { ModalType, useModals, useWallet } from '@/context/globalContext';
import { useGetSingleNoteQuery } from '@/hooks/useGetSingleNoteQuery';
import { notFound } from 'next/navigation';
import React, { useEffect, use } from 'react';

interface PageProps {
  params: Promise<{ noteid: number }>;
}

const page = ({ params }: PageProps) => {
  const { noteid } = use(params);
  const {
    wallet: { isConnected },
  } = useWallet();
  const { openModal, closeModal } = useModals();
  const { Note: initialValues, isNoteNotFound } = useGetSingleNoteQuery(noteid);

  useEffect(() => {
    if (isConnected || !initialValues) return;
    openModal(ModalType.LOGIN, { hideCloseButton: true });
    return () => {
      closeModal(ModalType.LOGIN);
      closeModal(ModalType.WALLET_LIST);
    };
  }, [isConnected, initialValues, openModal, closeModal]);
  if (isNoteNotFound) notFound();
  return (
    <div>
      <BreadCrumbs
        crumbs={[
          {
            label: 'Notes',
            href: `/dreps/notes`,
          },
          ...(initialValues?.title
            ? [
                {
                  label: `Title (${initialValues.title})`,
                },
              ]
            : []),
        ]}
      />
      <div className="drep_radial_bg mt-4 flex items-center justify-center">
        <div className="form_container h-full">
          <div className="w-full bg-white p-10">
            <div className="flex flex-row items-center justify-between">
              <h2 className="w-[85%] shrink grow basis-0 text-4xl leading-10 font-bold">
                Update Note
              </h2>
              <div className="flex w-[15%] items-center justify-center text-center text-base leading-4 font-medium">
                <ViewDraftsButton isUpdating={true} />
              </div>
            </div>
            {initialValues && (
              <UpdateNoteForm noteId={noteid} initialValues={initialValues} />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default page;
