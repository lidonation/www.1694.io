'use client';

import { useTranslations } from 'next-intl';
import { cx } from '@/components/ui/classes';
import {
  readinessStep,
  type VoteReadiness as Readiness,
} from '@/lib/votingCenter/readiness';

export function VoteReadiness({ vote, rationale }: Readiness) {
  const t = useTranslations('votingCenter');
  const step = readinessStep({ vote, rationale });
  const done = Number(Boolean(vote)) + Number(rationale);
  const segment = (complete: boolean) =>
    cx(
      'h-1.5 rounded-pill',
      complete
        ? 'bg-status-success'
        : 'bg-surface-sunken shadow-[inset_0_0_0_1px_var(--border-subtle)]',
    );
  return (
    <span className="border-border-subtle -mx-space-4 mt-space-1 gap-space-2 px-space-4 pt-space-3 flex flex-col border-t">
      <span className="sr-only">
        {t('readiness.summary', {
          step: t(`readiness.${step}`),
          vote: vote ? t(`choice.${vote}`) : t('readiness.notChosen'),
          rationale: t(rationale ? 'readiness.added' : 'readiness.missing'),
        })}
      </span>
      <span aria-hidden="true" className="gap-space-2 flex flex-col">
        <span className="type-caption gap-space-2 flex justify-between">
          <span
            className={cx(
              'font-semibold',
              step === 'ready' ? 'text-status-success' : 'text-text-primary',
            )}
          >
            {t(`readiness.${step}`)}
          </span>
          <span className="text-text-secondary">
            {t('readiness.progress', { done, total: 2 })}
          </span>
        </span>
        <span className="gap-space-1 grid grid-cols-2">
          <span className={segment(Boolean(vote))} />
          <span className={segment(rationale)} />
        </span>
        <span className="type-caption text-text-secondary gap-space-1 grid grid-cols-2">
          <span>
            {vote
              ? t('readiness.yourVoteChoice', { choice: t(`choice.${vote}`) })
              : t('readiness.yourVote')}
          </span>
          <span>{t('readiness.rationale')}</span>
        </span>
      </span>
    </span>
  );
}
