'use client';

import { useRef } from 'react';
import { Button as UiButton } from '@ui-sdk/react/button';
import { MenuItem } from '@ui-sdk/react/menu';
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { openPreferences } from './dialogState';
import type { PreferencesEntryProps } from './preferences.types';

export function PreferencesEntry({ mobile = false }: PreferencesEntryProps) {
  const t = useTranslations('preferences');
  const row = useRef<HTMLDivElement>(null);
  const contents = (
    <>
      <Icon name="settings" size={20} />
      {t('title')}
    </>
  );
  const onClick = (event: React.MouseEvent<HTMLElement>) => {
    openPreferences(event.currentTarget, mobile);
  };
  if (mobile)
    return (
      <UiButton
        data-preferences-entry
        className="mobile-menu-row gap-space-3 w-full"
        onClick={onClick}
      >
        {contents}
      </UiButton>
    );
  return (
    <MenuItem
      ref={row}
      value="preferences"
      closeOnSelect={false}
      data-preferences-entry
      onSelect={() => {
        if (row.current) openPreferences(row.current, false);
      }}
      className="type-body ui-focus:outline-focus-ring rounded-small data-highlighted:bg-state-hover ui-focus:outline-2 ui-focus:-outline-offset-2 gap-space-3 px-space-4 py-space-2 flex min-h-11 w-full cursor-pointer items-center text-start"
    >
      {contents}
    </MenuItem>
  );
}
