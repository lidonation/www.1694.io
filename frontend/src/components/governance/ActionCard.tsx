'use client';

import { useTranslations } from 'next-intl';
import { useId, useState, type ReactNode } from 'react';
import { IconButton } from '@/components/ui/IconButton';
import { handleCopyText } from '@/lib/utils';
export const useActionCardTranslations = () =>
  useTranslations('governanceActionCards');
export function ActionCard({
  title,
  isText = false,
  children,
}: {
  title: string;
  /** Holds no figure, so it stays readable in an old saved copy (#897). */
  isText?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      data-offline-text={isText ? '' : undefined}
      className="rounded-large border-border-subtle bg-surface-raised gap-space-5 p-space-6 flex min-w-0 flex-col border"
    >
      <h2 id={id} className="type-title-md">
        {title}
      </h2>
      {children}
    </section>
  );
}
export function ActionCopyValue({
  value,
  label,
  displayValue,
}: {
  value: string;
  label?: string;
  displayValue?: ReactNode;
}) {
  const t = useActionCardTranslations();
  const [outcome, setOutcome] = useState('');
  return (
    <div className="gap-space-2 flex min-w-0 items-start">
      <span
        className="type-mono min-w-0 flex-1 [text-wrap:balance] wrap-anywhere"
        translate="no"
        dir="ltr"
      >
        {displayValue ?? value}
      </span>
      <IconButton
        icon="copy"
        label={t('copy', { value: label ?? value })}
        onClick={() =>
          handleCopyText(
            value,
            () => setOutcome(t('copied')),
            () => setOutcome(t('copyFailed')),
          )
        }
      />
      <span
        aria-live="polite"
        className="type-caption text-text-secondary empty:hidden"
      >
        {outcome}
      </span>
    </div>
  );
}
