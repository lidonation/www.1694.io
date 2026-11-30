'use client';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@ui-sdk/react/select';
import { useTranslations } from 'next-intl';
import { cx, outlinedControl } from './classes';
import type { SelectButtonProps } from './controls.types';
import { Icon } from './Icon';

export type { SelectButtonProps, SelectOption } from './controls.types';

function LabelledValue({ label }: { label: string }) {
  const t = useTranslations('ui');
  return (
    <span>
      {t.rich('labelledValue', { label, value: () => <SelectValue /> })}
    </span>
  );
}

export function SelectButton({
  label,
  showLabel,
  labelAboveOnMobile,
  options,
  value,
  defaultValue,
  onValueChange,
  name,
  disabled,
  'data-preview': preview,
}: SelectButtonProps) {
  return (
    <Select
      items={options}
      value={value}
      defaultValue={defaultValue}
      onValueChange={(next) => {
        if (typeof next === 'string') onValueChange?.(next);
      }}
      name={name}
      disabled={disabled}
    >
      <SelectLabel
        className={
          labelAboveOnMobile ? 'type-label mb-2 block md:sr-only' : 'sr-only'
        }
      >
        {label}
      </SelectLabel>
      <SelectTrigger
        data-preview={preview}
        className={cx(
          'type-label rounded-pill inline-flex min-h-10 max-w-full shrink-0 cursor-pointer items-center gap-2 py-2 ps-4 pe-3 text-start data-disabled:cursor-not-allowed',
          labelAboveOnMobile && 'w-full',
          outlinedControl,
        )}
      >
        {showLabel && labelAboveOnMobile && (
          <>
            <span className="hidden min-w-0 md:inline">
              <LabelledValue label={label} />
            </span>
            <span className="min-w-0 md:hidden">
              <SelectValue />
            </span>
          </>
        )}
        {showLabel && !labelAboveOnMobile && <LabelledValue label={label} />}
        {!showLabel && <SelectValue />}
        <span className="ms-auto shrink-0">
          <Icon name="chevron-down" size={16} />
        </span>
      </SelectTrigger>
      <SelectContent
        align="start"
        sideOffset={4}
        className="rounded-medium border-border-control bg-surface-raised text-text-primary max-h-80 min-w-55 overflow-y-auto border p-2"
      >
        {options.map((option) => (
          <SelectItem
            key={option.value}
            value={option.value}
            className={cx(
              'type-body rounded-small flex h-11 cursor-pointer items-center justify-between gap-4 ps-4 pe-3',
              'not-data-selected:data-highlighted:bg-state-hover data-selected:bg-surface-sunken data-selected:font-semibold',
              'ui-focus:outline-2 ui-focus:-outline-offset-2 ui-focus:outline-focus-ring',
            )}
          >
            {option.label}
            <SelectItemIndicator className="text-action-primary flex">
              <Icon name="check" size={16} />
            </SelectItemIndicator>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
