'use client';
import React, { useRef, useState } from 'react';
import Button from './Button';
import { validateProfileImage } from '@/lib/profileLimits';
import { useGlobalNotifications } from '@/context/globalNotificationContext';
interface ProfileUploadCardProps {
  registerUrl: any;
  control: any;
  setProfileUrl: any;
  isUpdate?: boolean;
  currentProfileUrl?: string;
}
const ProfileUploadCard = ({
  registerUrl,
  setProfileUrl,
  currentProfileUrl,
}: ProfileUploadCardProps) => {
  const hiddenInputRef = useRef(null);
  const selectionVersion = useRef(0);
  const { addErrorAlert } = useGlobalNotifications();
  const [preview, setPreview] = useState(null);
  const [isOverlay, setIsOverlay] = useState(false);
  const { ref: registerRef, name, ...rest } = registerUrl('profileUrl');
  // Show the saved image whenever a different saved URL arrives.
  const [shownProfileUrl, setShownProfileUrl] = useState<string | undefined>();
  if (currentProfileUrl && currentProfileUrl !== shownProfileUrl) {
    setShownProfileUrl(currentProfileUrl);
    setPreview(decodeURIComponent(currentProfileUrl).replace(/^"|"$/g, ''));
  }
  const preventDefault = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const selectFile = async (file?: File) => {
    const version = ++selectionVersion.current;
    if (!file) return;
    try {
      await validateProfileImage(file);
    } catch (error) {
      if (version === selectionVersion.current)
        addErrorAlert(
          error instanceof Error
            ? error.message
            : 'Cannot load profile limits. Please try again.',
        );
      return;
    }
    if (version !== selectionVersion.current) return;
    previewFile(file);
    setProfileUrl('profileUrl', file);
  };
  const previewFile = (file) => {
    const reader = new FileReader();
    const version = selectionVersion.current;
    reader.onloadend = () => {
      if (version === selectionVersion.current) setPreview(reader.result);
    };
    reader.readAsDataURL(file);
  };
  const handleDrop = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    await selectFile(e.dataTransfer.files[0]);
  };
  const handleRemove = () => {
    selectionVersion.current++;
    setPreview(null);
    hiddenInputRef.current.value = '';
    setProfileUrl('profileUrl', '');
    setIsOverlay(false);
  };
  return (
    <div className="gap-space-1 px-space-5 py-space-4 rounded-medium relative flex min-h-48 flex-col items-center justify-center border-2 border-zinc-100 bg-violet-50 text-center">
      <div
        className="transparent absolute top-0 left-0 h-full w-full"
        onDragOver={preventDefault}
        onDragEnter={preventDefault}
        onDrop={(e) => {
          handleDrop(e).then();
        }}
      ></div>

      {!preview ? (
        <img
          src="/svgs/user-circle-filled.svg"
          alt="upload"
          className="mb-space-4"
        />
      ) : (
        <div
          className="mb-space-4 relative flex aspect-video w-40 items-center justify-center"
          onMouseEnter={() => setIsOverlay(true)}
          onMouseLeave={() => setIsOverlay(false)}
        >
          <img
            src={preview as string}
            alt="Profile"
            className="h-full w-full object-contain"
          />
          <div
            className={`absolute top-0 left-0 flex h-full w-full flex-col items-center justify-center bg-slate-500 ${isOverlay ? 'opacity-90' : 'hidden'} cursor-pointer text-sm text-white`}
            onClick={handleRemove}
          >
            Remove
          </div>
        </div>
      )}
      <p className="mb-space-4 text-[11px] font-medium text-slate-500">
        {!preview
          ? 'Drag and drop your photo or'
          : 'Hover on the image to remove it'}
      </p>
      <Button handleClick={() => document.getElementById('fileInput').click()}>
        Upload
      </Button>
      <input
        type="file"
        id="fileInput"
        accept="image/jpeg,image/png"
        name={name}
        {...rest}
        ref={(e) => {
          registerRef(e);
          hiddenInputRef.current = e;
        }}
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          void selectFile(file);
        }}
        style={{ display: 'none' }}
      />
    </div>
  );
};

export default ProfileUploadCard;
