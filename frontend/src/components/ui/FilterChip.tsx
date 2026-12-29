'use client';

import { Toggle } from '@ui-sdk/react/toggle';
import { Button as UiButton } from '@ui-sdk/react/button';
import { useTranslations } from 'next-intl';
import { cx, outlinedControl } from './classes';
import type { FilterChipProps } from './controls.types';
import { Icon } from './Icon';

export type { FilterChipProps } from './controls.types';

export function FilterChip({ label, onRemove, ...props }: FilterChipProps) {
  const t = useTranslations('ui');
  return (
    <UiButton
      {...props}
      aria-label={t('removeFilter', { filter: label })}
      onClick={() => onRemove()}
      className={cx(
        'type-body-small rounded-pill gap-space-2 ps-space-3 pe-space-2 inline-flex h-8 shrink-0 cursor-pointer items-center data-disabled:cursor-not-allowed',
        outlinedControl,
      )}
    >
      <span className="min-w-0 truncate">{label}</span>
      <span className="text-text-secondary flex shrink-0">
        <Icon name="x" size={16} />
      </span>
    </UiButton>
  );
}

export function ToggleFilterChip({
  label,
  pressed,
  onPressedChange,
  ...props
}: {
  label: string;
  pressed: boolean;
  onPressedChange: (pressed: boolean) => void;
  'aria-disabled'?: boolean;
  'aria-describedby'?: string;
  'data-filter-focus'?: string;
}) {
  return (
    <Toggle
      {...props}
      pressed={pressed}
      onPressedChange={(value, details) => {
        details.cancel();
        onPressedChange(value);
      }}
      className={cx(
        'type-body-small rounded-pill data-pressed:border-action-primary data-pressed:text-action-primary gap-space-2 px-space-3 relative inline-flex h-9 items-center border after:absolute after:inset-x-0 after:-inset-y-1 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 data-pressed:border-2',
        outlinedControl,
      )}
    >
      <span aria-hidden="true" className="w-4">
        {pressed ? '✓' : ''}
      </span>
      {label}
    </Toggle>
  );
}
