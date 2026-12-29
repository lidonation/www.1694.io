import React from 'react';

const PostInput = ({
  inputName,
  id,
  placeholder,
  registerValue,
  errors,
  dataTestId,
  isDisabled,
}) => {
  return (
    <div className="gap-space-1 flex flex-col">
      <label>{inputName}</label>
      <input
        type="text"
        className={`py-space-3 pr-space-3 pl-space-5 border ${
          isDisabled && 'pointer-events-none'
        } rounded-pill border-zinc-100`}
        data-testid={dataTestId}
        {...registerValue(id)}
        placeholder={placeholder}
        readOnly={isDisabled}
      />
      <div className="text-sm text-red-500" data-testid="error-msg">
        <span>{errors[id] && errors[id].message}</span>
      </div>
    </div>
  );
};

export default PostInput;
