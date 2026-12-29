'use client';

import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import type { QueueStatus } from '@/lib/votingCenter';

const kinds = {
  notStarted: 'neutral',
  drafting: 'info',
  voted: 'success',
  changed: 'warning',
} as const;

export function QueueStatusBadge({
  status,
  withLine = true,
}: {
  status: QueueStatus;
  withLine?: boolean;
}) {
  const t = useTranslations('votingCenter');
  const label =
    status.kind === 'voted'
      ? t('status.voted', { choice: t(`choice.${status.vote}`) })
      : t(`status.${status.kind}`);
  return (
    <span className="gap-space-2 flex min-w-0 flex-col items-start">
      <Badge kind={kinds[status.kind]}>{label}</Badge>
      {withLine && status.kind === 'changed' ? (
        <span className="type-caption text-text-secondary">
          {t('status.changedLine', {
            vote: t(`choice.${status.vote}`),
            lean: t(`choice.${status.lean}`),
          })}
        </span>
      ) : null}
    </span>
  );
}
