'use client';

import { useLocale, useTranslations } from 'next-intl';
import { cx, focusRing } from '@/components/ui/classes';
import { Icon } from '@/components/ui/Icon';
import { useCopyOutcome } from '@/hooks/useCopyOutcome';
import type { NextStep } from '@/hooks/useNextSteps';
import { Link } from '@/navigation';

const row = cx(
  'flex min-h-15 w-full items-center gap-space-4 px-space-1 py-space-4 text-start',
  'ui-hover:bg-surface-sunken rounded-small',
  focusRing,
);

function StepText({ step, done }: { step: NextStep; done?: string }) {
  const t = useTranslations('transactionPage.next');
  return (
    <>
      <span className="min-w-0 flex-1">
        <span className="type-label text-action-primary block">
          {t(`${step.key}.label`, { name: step.name ?? '' })}
        </span>
        <span className="type-body-small text-text-secondary block">
          <span role={step.copies ? 'status' : undefined}>
            {done ?? t(`${step.key}.hint`, { count: step.count ?? 0 })}
          </span>
        </span>
      </span>
      <span className="text-action-primary">
        <Icon name={step.copies ? 'copy' : 'arrow-right'} size={20} />
      </span>
    </>
  );
}

function CopyStep({ step }: { step: NextStep }) {
  const t = useTranslations('transactionPage.receipt');
  const locale = useLocale();
  const { copy, outcome } = useCopyOutcome();
  return (
    <button
      type="button"
      className={cx(row, 'cursor-pointer')}
      onClick={() =>
        void copy(
          new URL(`/${locale}${step.href}`, window.location.origin).href,
        )
      }
    >
      <StepText step={step} done={outcome ? t(outcome) : undefined} />
    </button>
  );
}

export function NextSteps({ steps }: { steps: NextStep[] }) {
  return (
    <ul className="divide-border-subtle border-border-subtle divide-y border-y">
      {steps.map((step) => (
        <li key={step.key}>
          {step.copies ? (
            <CopyStep step={step} />
          ) : (
            <Link href={step.href} className={cx(row, 'no-underline')}>
              <StepText step={step} />
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}
