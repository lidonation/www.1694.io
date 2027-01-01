'use client';

import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from '@ui-sdk/react/collapsible';
import { Button } from '@/components/ui/Button';
import { cx, focusRing } from '@/components/ui/classes';
import { Icon } from '@/components/ui/Icon';

const shownRows = 10;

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
  const t = useTranslations('entityDirectory.network');
  const [chosen, setChosen] = useState<boolean>();
  const [all, setAll] = useState(false);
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
        <ul className="px-space-4 flex min-w-0 flex-col">
          {(all ? rows : rows.slice(0, shownRows)).map(({ key, content }) => (
            <li
              key={key}
              data-network-row
              className="border-border-subtle py-space-3 gap-space-3 flex min-w-0 items-center border-t wrap-anywhere"
            >
              {content}
            </li>
          ))}
        </ul>
        {rows.length > shownRows && (
          <div className="px-space-4 pb-space-3">
            <Button variant="text" onClick={() => setAll(!all)}>
              {all ? t('showFewer') : t('showAll', { count: rows.length })}
            </Button>
          </div>
        )}
      </CollapsiblePanel>
    </Collapsible>
  );
}
