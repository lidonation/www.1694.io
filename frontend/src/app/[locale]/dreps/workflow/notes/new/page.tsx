'use client';
import BreadCrumbs from '@/components/molecules/BreadCrumbs';
import ViewDraftsButton from '@/components/molecules/ViewDraftsButton';
import NewNoteForm from '@/components/organisms/NewNoteForm';
import { SignInToContinue } from '@/components/organisms/SignInToContinue';
import React, { Suspense } from 'react';

const NewNotePage = () => {
  return (
    <div>
      <SignInToContinue />
      <BreadCrumbs
        crumbs={[
          {
            label: 'Notes',
            href: `/dreps/notes`,
          },
          {
            label: `New`,
            href: `/dreps/workflow/notes/new`,
          },
        ]}
      />
      <div className="drep_radial_bg mt-4 flex items-center justify-center">
        <div className="form_container h-full">
          <div className="w-full bg-white p-10">
            <div className="flex flex-row items-center justify-between">
              <h2 className="w-[85%] shrink grow basis-0 text-4xl leading-10 font-bold">
                New Note
              </h2>
              <div className="flex w-[15%] items-center justify-center text-center text-base leading-4 font-medium">
                <ViewDraftsButton />
              </div>
            </div>
            <Suspense fallback={null}>
              <NewNoteForm />
            </Suspense>
          </div>
        </div>
      </div>
    </div>
  );
};

export default NewNotePage;
