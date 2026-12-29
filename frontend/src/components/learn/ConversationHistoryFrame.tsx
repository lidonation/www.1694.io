import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import { HISTORY_ID } from '@/lib/cip1694/history';
import './conversation-history.css';

/** Shared section, anchor heading and Closed badge for every archive state. */
export function ConversationHistoryFrame({
  children,
}: {
  children: ReactNode;
}) {
  const t = useTranslations('cipHistory');
  return (
    <section
      className="cip-history mt-space-7 gap-space-5 flex min-w-0 flex-col"
      aria-labelledby={HISTORY_ID}
    >
      <div className="gap-space-3 flex flex-wrap items-center">
        <h2 id={HISTORY_ID} className="type-title-md text-text-primary">
          {t('title')}
        </h2>
        <Badge kind="neutral">{t('closed')}</Badge>
      </div>
      {children}
    </section>
  );
}

/** Suspense fallback while archive page one is still loading. */
export function ConversationHistoryLoading() {
  const t = useTranslations('cipHistory');
  return (
    <ConversationHistoryFrame>
      <LoadingPlaceholder label={t('loading')}>
        <Skeleton className="h-32 w-full" />
      </LoadingPlaceholder>
    </ConversationHistoryFrame>
  );
}
