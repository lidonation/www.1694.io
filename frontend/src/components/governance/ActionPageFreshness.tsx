'use client';

import { useTransition } from 'react';
import { useRouter } from '@/navigation';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';

/** Stale-read notice; the source and freshness sit opposite the breadcrumbs. */
export function ActionPageFreshness() {
  const t = useTranslations('governanceActionStates');
  const { refresh } = useRouter();
  const [pending, startRefresh] = useTransition();
  return (
    <div
      className="gap-space-3 flex flex-col items-start"
      data-action-page-source
    >
      <p className="type-body-small text-text-secondary">
        {t('staleDescription')}
      </p>
      <Button
        variant="secondary"
        disabled={pending}
        aria-busy={pending || undefined}
        onClick={() => startRefresh(() => refresh())}
      >
        {pending ? t('checking') : t('checkAgain')}
      </Button>
    </div>
  );
}
