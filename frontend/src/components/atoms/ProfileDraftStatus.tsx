'use client';
import React from 'react';
import {
  PROFILE_DRAFT_SAVE_FAILED,
  type ProfileDraftState,
} from '@/lib/profileDraft';

const savedTime = (savedAt: number) =>
  new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  }).format(savedAt);

const ProfileDraftStatus = ({
  state,
  savedAt,
  onDownload,
}: {
  state: ProfileDraftState;
  savedAt: number | null;
  onDownload: () => void;
}) => (
  <div className="flex flex-col gap-1 text-sm text-gray-800">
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

export default ProfileDraftStatus;
