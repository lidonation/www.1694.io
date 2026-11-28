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

function ClearButton({ onClick }: { onClick: () => void }) {
  const t = useTranslations('ui');
  return (
    <UiButton
      aria-label={t('clearSearch')}
      onClick={onClick}
      className={cx(
        'text-text-secondary ui-hover:bg-surface-sunken absolute end-1 flex size-8 cursor-pointer items-center justify-center rounded-full',
        focusRing,
      )}
    >
      <Icon name="x" size={16} />
    </UiButton>
  );
}

export function SearchField({
  label,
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
      className="relative flex items-center"
    >
      <FieldLabel className="sr-only">{label}</FieldLabel>
      <span className="text-text-secondary pointer-events-none absolute start-3 flex">
        <Icon name="search" size={20} />
      </span>
      <Input
        {...props}
        type="search"
        className={cx(
          inputBase,
          'rounded-pill ps-10',
          // The field draws its own clear button in place of the browser's.
          onClear && '[&::-webkit-search-cancel-button]:appearance-none',
          clearable ? 'pe-11' : 'pe-4',
        )}
      />
      {clearable ? (
        <ClearButton
          onClick={() => {
            onClear?.();
            field.current?.querySelector('input')?.focus();
          }}
        />
      ) : null}
    </UiField>
  );
}
