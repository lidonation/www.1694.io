'use client';

import {
  CheckboxIndicator,
  Checkbox as UiCheckbox,
} from '@ui-sdk/react/checkbox';
import { cx, focusRing } from './classes';
import type { CheckboxProps } from './controls.types';
import { Icon } from './Icon';

export type { CheckboxProps } from './controls.types';

export function Checkbox({
  label,
  checked,
  defaultChecked,
  onCheckedChange,
  name,
  disabled,
}: CheckboxProps) {
  return (
    <label
      data-slot="label"
      className="type-body text-text-primary has-data-disabled:text-text-secondary gap-space-2 inline-flex min-h-10 cursor-pointer items-center has-data-disabled:cursor-not-allowed"
    >
      <UiCheckbox
        checked={checked}
        defaultChecked={defaultChecked}
        onCheckedChange={(next) => onCheckedChange?.(next === true)}
        name={name}
        disabled={disabled}
        className={cx(
          'rounded-small border-border-control bg-surface-raised flex size-5 shrink-0 items-center justify-center border',
          'data-checked:border-action-primary data-checked:bg-action-primary data-checked:text-action-on-primary',
          'data-disabled:bg-border-subtle data-disabled:border-transparent',
          focusRing,
        )}
      >
        <CheckboxIndicator className="flex">
          <Icon name="check" size={16} />
        </CheckboxIndicator>
      </UiCheckbox>
      {label}
    </label>
  );
}
