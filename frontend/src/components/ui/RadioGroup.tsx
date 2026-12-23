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
      className="flex flex-col gap-1"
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
          cards && 'grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2',
          !cards && 'flex',
          !cards && (horizontal ? 'flex-wrap gap-x-4' : 'flex-col'),
        )}
      >
        {options.map((option) => (
          <div
            key={option.value}
            className={cx(
              'flex flex-col',
              cards &&
                'border-border-control rounded-medium has-data-checked:border-action-primary has-data-checked:ring-action-primary border px-3 py-1 has-data-checked:ring-1',
            )}
          >
            <label
              data-slot="label"
              className="type-body text-text-primary has-data-disabled:text-text-secondary flex min-h-11 cursor-pointer items-center gap-3 has-data-disabled:cursor-not-allowed"
            >
              <Radio
                value={option.value}
                aria-describedby={
                  option.description ? `${id}-${option.value}` : undefined
                }
                className={cx(
                  'border-border-control bg-surface-raised flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full border data-disabled:cursor-not-allowed',
                  'data-checked:border-action-primary',
                  focusRing,
                )}
              >
                <RadioIndicator className="bg-action-primary size-2.5 rounded-full" />
              </Radio>
              {option.label}
            </label>
            {option.description ? (
              <span
                id={`${id}-${option.value}`}
                className="type-body-small text-text-secondary -mt-2 ps-8 pb-2"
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
