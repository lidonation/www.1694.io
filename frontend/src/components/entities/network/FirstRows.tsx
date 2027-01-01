'use client';

import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';

const shownRows = 10;

/** The first ten items, then all of them on request. */
export function FirstRows<Item>({
  items,
  className,
  children,
}: {
  items: readonly Item[];
  /** Around the button. */
  className?: string;
  children: (shown: readonly Item[]) => ReactNode;
}) {
  const t = useTranslations('entityDirectory.network');
  const [all, setAll] = useState(false);
  return (
    <>
      {children(all ? items : items.slice(0, shownRows))}
      {items.length > shownRows && (
        <div className={className}>
          <Button variant="text" onClick={() => setAll(!all)}>
            {all ? t('showFewer') : t('showAll', { count: items.length })}
          </Button>
        </div>
      )}
    </>
  );
}
