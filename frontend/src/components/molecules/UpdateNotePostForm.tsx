import React from 'react';
import PostInput from '../atoms/PostInput';
import PostSubmitArea from '../atoms/PostSubmitArea';
import PostVisiblityInput from '../atoms/PostVisiblityInput';
import CustomAutocomplete from '../atoms/PostAutoComplete';
import MarkdownEditor from '../atoms/MarkdownEditor';

const UpdateNotePostForm = ({
  register,
  control,
  errors,
  createdAt,
  isLoading,
  isDisabled,
  draftStatus,
}) => {
  return (
    <div className="mt-3 flex flex-col gap-3">
      <PostInput
        inputName={'Note Title'}
        id={'postTitle'}
        placeholder={'Note Title'}
        registerValue={register}
        errors={errors}
        dataTestId={'post-title-input'}
        isDisabled={isDisabled}
      />
      <CustomAutocomplete
        control={control}
        inputName="Tags"
        id="postTag"
        placeholder="Enter tags"
        options={[]}
        errors={errors}
        dataTestId={'post-tag-input'}
        isDisabled={isDisabled}
      />
      <MarkdownEditor
        name="postText"
        control={control}
        errors={errors}
        previewNoteUploads
      />
      <PostVisiblityInput
        registerVisibility={register}
        errors={errors}
        isDisabled={isDisabled}
      />
      {draftStatus}
      <PostSubmitArea
        isUpdating={true}
        noteCreatedAt={createdAt}
        isLoading={isLoading}
      />
    </div>
  );
};

export default UpdateNotePostForm;
