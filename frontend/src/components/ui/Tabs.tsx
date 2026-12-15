'use client';

import {
  Tabs as UiTabs,
  TabsList,
  TabsPanel,
  TabsTab,
} from '@ui-sdk/react/tabs';
import { cx, focusRing } from './classes';
import type { TabsProps } from './navigation.types';

export type { TabItem, TabsProps } from './navigation.types';

export function Tabs({
  label,
  tabs,
  value,
  defaultValue,
  onValueChange,
  listFrom,
}: TabsProps) {
  return (
    <UiTabs
      value={value}
      defaultValue={defaultValue}
      onValueChange={(next) => onValueChange?.(String(next))}
      className="flex flex-col gap-6"
    >
      <TabsList
        aria-label={label}
        className={cx(
          'border-border-subtle max-w-full gap-7 overflow-x-auto border-b',
          listFrom === 'md' ? 'hidden md:flex' : 'flex',
        )}
      >
        {tabs.map((tab) => (
          <TabsTab
            key={tab.value}
            value={tab.value}
            disabled={tab.disabled}
            className={cx(
              'type-label text-text-secondary relative grid shrink-0 cursor-pointer pt-1 pb-2.5 font-normal whitespace-nowrap',
              'after:absolute after:inset-x-0 after:bottom-0 after:h-0.75',
              'ui-hover:text-text-primary data-selected:text-text-primary data-selected:after:bg-action-primary data-selected:font-semibold',
              'data-disabled:cursor-not-allowed data-disabled:opacity-60',
              focusRing,
            )}
          >
            <span className="col-start-1 row-start-1">{tab.label}</span>
            <span
              aria-hidden="true"
              className="invisible col-start-1 row-start-1 font-semibold"
            >
              {tab.label}
            </span>
          </TabsTab>
        ))}
      </TabsList>
      {tabs.map((tab) => (
        <TabsPanel
          key={tab.value}
          value={tab.value}
          keepMounted={tab.keepMounted}
          className={focusRing}
        >
          {tab.content}
        </TabsPanel>
      ))}
    </UiTabs>
  );
}
