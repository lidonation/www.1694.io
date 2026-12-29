'use client';

import { Button as UiButton } from '@ui-sdk/react/button';
import { FieldLabel, Field as UiField } from '@ui-sdk/react/field';
import { Input } from '@ui-sdk/react/input';
import { useTranslations } from 'next-intl';
import { useRef } from 'react';
import { cx, focusRing, inputBase } from './classes';
import type { SearchFieldProps } from './controls.types';
import { Icon } from './Icon';

export type { SearchFieldProps } from './controls.types';

function ClearButton({
  onClick,
  label,
}: {
  onClick: () => void;
  label?: string;
}) {
  const t = useTranslations('ui');
  return (
    <UiButton
      aria-label={label ?? t('clearSearch')}
      onClick={onClick}
      className={cx(
        'text-text-secondary ui-hover:bg-surface-sunken rounded-pill absolute end-1 flex size-8 cursor-pointer items-center justify-center',
        focusRing,
      )}
    >
      <Icon name="x" size={16} />
    </UiButton>
  );
}

export function SearchField({
  label,
  labelVisible = false,
  clearLabel,
  disabled,
  onClear,
  ...props
}: SearchFieldProps) {
  const field = useRef<HTMLDivElement>(null);
  const clearable = Boolean(onClear && props.value);
  return (
    <UiField
      ref={field}
      disabled={disabled}
      className={cx(
        'relative flex',
        labelVisible ? 'gap-space-2 flex-col items-stretch' : 'items-center',
      )}
    >
      <FieldLabel className={labelVisible ? 'type-label' : 'sr-only'}>
        {label}
      </FieldLabel>
      <div className="relative flex w-full min-w-0 items-center">
        <span className="text-text-secondary pointer-events-none absolute start-3 flex">
          <Icon name="search" size={20} />
        </span>
        <Input
          {...props}
          type="search"
          className={cx(
            inputBase,
            'rounded-pill ps-space-7',
            // The field draws its own clear button in place of the browser's.
            onClear && '[&::-webkit-search-cancel-button]:hidden',
            clearable ? 'pe-space-7' : 'pe-space-4',
          )}
        />
        {clearable ? (
          <ClearButton
            label={clearLabel}
            onClick={() => {
              onClear?.();
              field.current?.querySelector('input')?.focus();
            }}
          />
        ) : null}
      </div>
    </UiField>
  );
}
