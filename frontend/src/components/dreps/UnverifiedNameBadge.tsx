'use client';

import type { RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import { InfoBubble } from '@/components/ui/InfoBubble';
import { StableHandleSlot } from '@/components/molecules/StableHandleSlot';
import type { parseDisplayHandle } from '@/components/ui/ADAHandleChip';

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
      className="gap-space-1 inline-flex shrink-0 items-center"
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

/** The badge and the reserved handle box. They wrap below the name, and the box wraps below a long badge, so a narrow row hides neither the name nor the handle. */
export function UnverifiedNameDetails({
  cardRef,
  handle,
}: {
  cardRef: RefObject<HTMLElement | null>;
  handle?: ReturnType<typeof parseDisplayHandle>;
}) {
  return (
    <span className="gap-space-2 flex max-w-full shrink-0 flex-wrap items-center">
      <UnverifiedNameBadge cardRef={cardRef} />
      <StableHandleSlot handle={handle} size="label" yields />
    </span>
  );
}
