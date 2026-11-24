'use client';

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
        'type-body-small rounded-pill inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 ps-3 pe-2 data-disabled:cursor-not-allowed',
        outlinedControl,
      )}
    >
      {label}
      <span className="text-text-secondary flex">
        <Icon name="x" size={16} />
      </span>
    </UiButton>
  );
}
