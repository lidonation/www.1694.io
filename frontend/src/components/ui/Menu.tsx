'use client';

import {
  MenuContent,
  MenuItem,
  MenuItemIndicator,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
  Menu as UiMenu,
} from '@ui-sdk/react/menu';
import { Link as LocaleLink } from '@/navigation';
import { cx, outlinedControl } from './classes';
import { Icon } from './Icon';
import type { MenuItemData, MenuProps } from './navigation.types';

export type { MenuItemData, MenuProps } from './navigation.types';

const rowClass = cx(
  'type-body text-text-primary flex h-11 w-full cursor-pointer items-center justify-between gap-space-4 rounded-small ps-space-4 pe-space-3 no-underline',
  'data-highlighted:bg-state-hover data-checked:bg-surface-sunken data-checked:font-semibold',
  'data-disabled:cursor-not-allowed data-disabled:text-text-secondary',
  'ui-focus:outline-2 ui-focus:-outline-offset-2 ui-focus:outline-focus-ring',
);

function actionRow(item: MenuItemData) {
  return (
    <MenuItem
      key={item.value}
      value={item.value}
      disabled={item.disabled}
      render={item.href ? <LocaleLink href={item.href} /> : undefined}
      className={rowClass}
    >
      {item.label}
    </MenuItem>
  );
}

export function Menu({
  trigger,
  triggerLabel,
  items,
  selected,
  onSelect,
  align = 'end',
  'data-preview': preview,
}: MenuProps) {
  const choice = selected !== undefined;
  return (
    <UiMenu onAction={choice ? undefined : (value) => onSelect?.(value)}>
      <MenuTrigger
        aria-label={triggerLabel}
        data-preview={preview}
        className={cx(
          'type-label rounded-pill gap-space-2 ps-space-4 pe-space-3 inline-flex h-10 shrink-0 cursor-pointer items-center',
          outlinedControl,
        )}
      >
        {trigger}
        <Icon name="chevron-down" size={16} />
      </MenuTrigger>
      <MenuContent
        side="bottom"
        align={align}
        sideOffset={4}
        className="rounded-medium border-border-control bg-surface-raised p-space-2 max-h-[min(24rem,var(--available-height,24rem))] min-w-55 overflow-y-auto border"
      >
        {choice ? (
          <MenuRadioGroup
            value={selected}
            onValueChange={(value) => onSelect?.(value)}
          >
            {items.map((item) => (
              <MenuRadioItem
                key={item.value}
                value={item.value}
                disabled={item.disabled}
                closeOnSelect
                className={rowClass}
              >
                {item.label}
                <MenuItemIndicator className="text-action-primary flex">
                  <Icon name="check" size={16} />
                </MenuItemIndicator>
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        ) : (
          items.map(actionRow)
        )}
      </MenuContent>
    </UiMenu>
  );
}
