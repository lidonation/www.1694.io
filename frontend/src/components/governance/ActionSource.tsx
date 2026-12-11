'use client';

import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import { DateValue } from '@/components/formatting/Values';

type Freshness = { epoch?: number | null; updatedAt?: string | null };

/** Chain source and read freshness, shown opposite the breadcrumbs. */
export function ActionSource({
  network,
  freshness,
  stale = false,
}: {
  network: 'mainnet' | 'preview';
  freshness?: Freshness | null;
  stale?: boolean;
}) {
  const t = useTranslations('governanceActionList');
  return (
    <div
      className="type-caption text-text-secondary gap-space-2 flex flex-wrap items-center"
      data-action-source
    >
      <Badge kind={network === 'preview' ? 'warning' : 'info'} mark="square">
        {t(network === 'preview' ? 'sourcePreview' : 'sourceMainnet')}
      </Badge>
      {freshness && <ActionFreshness freshness={freshness} />}
      {stale && <Badge kind="warning">{t('stale')}</Badge>}
    </div>
  );
}

export function ActionFreshness({ freshness }: { freshness: Freshness }) {
  const t = useTranslations('governanceActionList');
  return (
    <span>
      {freshness.epoch == null
        ? t('epochUnavailable')
        : t('epoch', { epoch: freshness.epoch })}
      {' · '}
      {t.rich('updated', {
        date: () => <DateValue value={freshness.updatedAt ?? null} hideEpoch />,
      })}
    </span>
  );
}
