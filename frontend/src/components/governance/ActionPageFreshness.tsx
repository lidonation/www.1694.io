'use client';

import { useTransition } from 'react';
import { useRouter } from '@/navigation';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { DateValue } from '@/components/formatting/Values';
import { useActionPageStatesCopy } from './useActionPageStatesCopy';
import type { ActionPageFreshness as Freshness } from './actionPageStates.types';

export function ActionPageFreshness({
  freshness,
  network,
}: {
  freshness: Freshness;
  network: 'mainnet' | 'preview';
}) {
  const { t, lang } = useActionPageStatesCopy();
  const list = useTranslations('governanceActionList');
  const { refresh } = useRouter();
  const [pending, startRefresh] = useTransition();
  return (
    <div
      className="gap-space-3 flex flex-col items-start"
      data-action-page-source
    >
      <div className="type-caption text-text-secondary gap-space-2 flex flex-wrap items-center">
        <Badge kind={network === 'preview' ? 'warning' : 'info'} mark="square">
          {list(network === 'preview' ? 'sourcePreview' : 'sourceMainnet')}
        </Badge>
        <span>
          {freshness.epoch === null
            ? list('epochUnavailable')
            : list('epoch', { epoch: freshness.epoch })}
          {' · '}
          {list.rich('updated', {
            date: () => <DateValue value={freshness.updatedAt} hideEpoch />,
          })}
        </span>
        {freshness.stale === true && (
          <Badge kind="warning">{list('stale')}</Badge>
        )}
      </div>
      {freshness.stale === true && (
        <>
          <p lang={lang} className="type-body-small text-text-secondary">
            {t('staleDescription')}
          </p>
          <Button
            lang={lang}
            variant="secondary"
            disabled={pending}
            aria-busy={pending || undefined}
            onClick={() => startRefresh(() => refresh())}
          >
            {pending ? t('checking') : t('checkAgain')}
          </Button>
        </>
      )}
    </div>
  );
}
