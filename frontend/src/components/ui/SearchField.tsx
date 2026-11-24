'use client';

import { FieldLabel, Field as UiField } from '@ui-sdk/react/field';
import { Input } from '@ui-sdk/react/input';
import { cx, inputBase } from './classes';
import type { SearchFieldProps } from './controls.types';
import { Icon } from './Icon';

export type { SearchFieldProps } from './controls.types';

export function SearchField({ label, disabled, ...props }: SearchFieldProps) {
  return (
    <UiField disabled={disabled} className="relative flex items-center">
      <FieldLabel className="sr-only">{label}</FieldLabel>
      <span className="text-text-secondary pointer-events-none absolute start-3 flex">
        <Icon name="search" size={20} />
      </span>
      <Input
        {...props}
        type="search"
        className={cx(inputBase, 'rounded-pill ps-10 pe-4')}
      />
    </UiField>
  );
}
