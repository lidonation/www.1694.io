'use client';
import { useTimeOfDayFormatter } from '@/components/formatting/Values';
import React from 'react';
import {
  PROFILE_DRAFT_SAVE_FAILED,
  type ProfileDraftState,
} from '@/lib/profileDraft';

const ProfileDraftStatus = ({
  state,
  savedAt,
  onDownload,
}: {
  state: ProfileDraftState;
  savedAt: number | null;
  onDownload: () => void;
}) => {
  const savedTime = useTimeOfDayFormatter();
  return (
    <div className="gap-space-1 flex flex-col text-sm text-gray-800">
      <p role="status">
        {state === 'saved' &&
          savedAt !== null &&
          `Saved at ${savedTime(savedAt)}`}
        {state === 'unsaved' && 'Unsaved changes'}
        {state === 'failed' && PROFILE_DRAFT_SAVE_FAILED}
      </p>
      {state === 'failed' && (
        <button
          type="button"
          className="w-fit text-blue-800 underline"
          onClick={onDownload}
        >
          Download these values as a file
        </button>
      )}
      <p className="text-xs text-gray-600">
        A draft is kept on this browser only. It is not a backup, and clearing
        browser data removes it.
      </p>
    </div>
  );
};

export default ProfileDraftStatus;
