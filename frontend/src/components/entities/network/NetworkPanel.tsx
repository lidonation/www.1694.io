'use client';

import { useState, type ReactNode } from 'react';
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from '@ui-sdk/react/collapsible';
import { cx, focusRing } from '@/components/ui/classes';
import { Icon } from '@/components/ui/Icon';
import { FirstRows } from './FirstRows';

/** One group of the list. It opens by itself when `opened`, until a reader decides. */
export function NetworkPanel({
  title,
  detail,
  opened = false,
  rows,
}: {
  title: string;
  detail: string;
  opened?: boolean;
  rows: { key: string; content: ReactNode }[];
}) {
  const [chosen, setChosen] = useState<boolean>();
  return (
    <Collapsible
      open={chosen ?? opened}
      onOpenChange={setChosen}
      className="border-border-subtle bg-surface-raised rounded-large min-w-0 overflow-hidden border"
      data-network-group
    >
      <h2>
        <CollapsibleTrigger
          disabled={rows.length === 0}
          className={cx(
            'group gap-space-3 p-space-4 flex w-full min-w-0 items-center justify-between text-start wrap-anywhere not-data-disabled:cursor-pointer',
            'ui-focus:-outline-offset-4',
            focusRing,
          )}
        >
          <span className="gap-space-1 flex min-w-0 flex-col">
            <span className="type-body-strong">{title}</span>
            <span className="type-body-small text-text-secondary">
              {detail}
            </span>
          </span>
          {rows.length > 0 && (
            <span className="group-aria-expanded:rotate-180">
              <Icon name="chevron-down" size={20} />
            </span>
          )}
        </CollapsibleTrigger>
      </h2>
      <CollapsiblePanel>
        <FirstRows items={rows} className="px-space-4 pb-space-3">
          {(shown) => (
            <ul className="px-space-4 flex min-w-0 flex-col">
              {shown.map(({ key, content }) => (
                <li
                  key={key}
                  data-network-row
                  className="border-border-subtle py-space-3 gap-space-3 flex min-w-0 items-center border-t wrap-anywhere"
                >
                  {content}
                </li>
              ))}
            </ul>
          )}
        </FirstRows>
      </CollapsiblePanel>
    </Collapsible>
  );
}
