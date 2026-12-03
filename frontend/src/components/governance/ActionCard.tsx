'use client';
import { useId, useState, type ReactNode } from 'react';
import { useFeatureTranslations } from '@/hooks/useFeatureTranslations';
import english from '../../../messages/governance-action-cards.en.json';
import { IconButton } from '@/components/ui/IconButton';
import { handleCopyText } from '@/lib/utils';
export const useActionCardTranslations = () =>
  useFeatureTranslations('governanceActionCards', english);
export function ActionCard({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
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
  displayValue?: string;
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
