'use client';

import type { RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import { InfoBubble } from '@/components/ui/InfoBubble';

/** Marks a DRep name read from metadata that no longer matches its on-chain hash. */
export function UnverifiedNameBadge({
  cardRef,
}: {
  /** The block the name sits in; the explanation card takes its width on small screens. */
  cardRef: RefObject<HTMLElement | null>;
}) {
  const t = useTranslations('common');
  return (
    <span
      data-unverified-name=""
      className="inline-flex shrink-0 items-center gap-1"
    >
      <Badge kind="warning">{t('drepNameUnverified')}</Badge>
      <InfoBubble
        label={t('drepNameUnverifiedLabel')}
        title={t('drepNameUnverifiedTitle')}
        cardRef={cardRef}
      >
        {t('drepNameUnverifiedHelp')}
      </InfoBubble>
    </span>
  );
}
