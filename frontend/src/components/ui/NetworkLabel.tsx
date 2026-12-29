'use client';

import { useTranslations } from 'next-intl';
import { cx } from './classes';
import type { NetworkLabelProps } from './feedback.types';

export type { NetworkLabelProps } from './feedback.types';

export function NetworkLabel({ network }: NetworkLabelProps) {
  const t = useTranslations('feedback');
  return (
    <span
      className={cx(
        'type-caption-strong rounded-pill px-space-2 inline-flex min-h-5.5 items-center border',
        network === 'preview'
          ? 'border-status-warning bg-status-warning-bg text-status-warning'
          : 'border-border-control bg-surface-raised text-text-secondary',
      )}
    >
      {t(network)}
    </span>
  );
}
