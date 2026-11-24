'use client';

import {
  FieldDescription,
  FieldError,
  FieldLabel,
  Field as UiField,
} from '@ui-sdk/react/field';
import { Input } from '@ui-sdk/react/input';
import { cx, inputBase } from './classes';
import type { FieldProps } from './controls.types';

export type { FieldProps } from './controls.types';

export function Field({
  label,
  description,
  error,
  disabled,
  ...props
}: FieldProps) {
  return (
    <UiField
      disabled={disabled}
      invalid={error ? true : undefined}
      className="flex flex-col gap-1.5"
    >
      <FieldLabel className="type-label text-text-primary">{label}</FieldLabel>
      <Input {...props} className={cx(inputBase, 'rounded-medium px-3')} />
      {error ? (
        <FieldError match className="type-body-small text-status-danger">
          {error}
        </FieldError>
      ) : null}
      {description ? (
        <FieldDescription className="type-body-small text-text-secondary">
          {description}
        </FieldDescription>
      ) : null}
    </UiField>
  );
}
