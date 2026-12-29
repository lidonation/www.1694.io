import React from 'react';

const TextAreaInput = ({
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
      <textarea
        type="text"
        className={`py-space-3 pr-space-3 pl-space-5 border ${
          isDisabled && 'pointer-events-none'
        } rounded-medium border-zinc-100`}
        data-testid={dataTestId}
        {...registerValue(id)}
        placeholder={placeholder}
        readOnly={isDisabled}
      />
      <div className="text-sm text-red-700" data-testid="error-msg">
        {errors[id] && errors[id].message}
      </div>
    </div>
  );
};

export default TextAreaInput;
