'use client';

import { useId } from 'react';
import { FieldError, FieldLabel, Field as UiField } from '@ui-sdk/react/field';
import {
  Radio,
  RadioIndicator,
  RadioGroup as UiRadioGroup,
} from '@ui-sdk/react/radio';
import { cx, focusRing } from './classes';
import type { RadioGroupProps } from './controls.types';

export type { RadioGroupProps } from './controls.types';

export function RadioGroup({
  label,
  error,
  required,
  options,
  value,
  defaultValue,
  onValueChange,
  name,
  disabled,
  horizontal,
  cards,
}: RadioGroupProps) {
  const id = useId();
  return (
    <UiField
      invalid={error ? true : undefined}
      disabled={disabled}
      className="gap-space-1 flex flex-col"
    >
      <FieldLabel className="type-label text-text-primary">{label}</FieldLabel>
      <UiRadioGroup
        value={value}
        defaultValue={defaultValue}
        onValueChange={(next) => {
          if (typeof next === 'string') onValueChange?.(next);
        }}
        name={name}
        required={required}
        className={cx(
          cards && 'gap-space-3 pt-space-1 grid grid-cols-1 sm:grid-cols-2',
          !cards && 'flex',
          !cards && (horizontal ? 'gap-x-space-4 flex-wrap' : 'flex-col'),
        )}
      >
        {options.map((option) => (
          <div
            key={option.value}
            className={cx(
              'flex flex-col',
              cards &&
                'border-border-control rounded-medium has-data-checked:border-action-primary has-data-checked:ring-action-primary px-space-3 py-space-1 border has-data-checked:ring-1',
            )}
          >
            <label
              data-slot="label"
              className="type-body text-text-primary has-data-disabled:text-text-secondary gap-space-3 flex min-h-11 cursor-pointer items-center has-data-disabled:cursor-not-allowed"
            >
              <Radio
                value={option.value}
                aria-describedby={
                  option.description ? `${id}-${option.value}` : undefined
                }
                className={cx(
                  'border-border-control bg-surface-raised rounded-pill flex size-5 shrink-0 cursor-pointer items-center justify-center border data-disabled:cursor-not-allowed',
                  'data-checked:border-action-primary',
                  focusRing,
                )}
              >
                <RadioIndicator className="bg-action-primary rounded-pill size-2.5" />
              </Radio>
              {option.label}
            </label>
            {option.description ? (
              <span
                id={`${id}-${option.value}`}
                className="type-body-small text-text-secondary -mt-space-2 ps-space-6 pb-space-2"
              >
                {option.description}
              </span>
            ) : null}
          </div>
        ))}
      </UiRadioGroup>
      {error ? (
        <FieldError match className="type-body-small text-status-danger">
          {error}
        </FieldError>
      ) : null}
    </UiField>
  );
}
