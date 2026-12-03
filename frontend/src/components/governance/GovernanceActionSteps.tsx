'use client';

import { useLocale } from 'next-intl';
import english from '../../../messages/governance-action-detail.en.json';
import { useFeatureTranslations } from '@/hooks/useFeatureTranslations';
import { cx } from '@/components/ui/classes';
import type { GovernanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';

type Point = GovernanceActionDetailRecord['lifecycle']['submission'] | null;
type Step = {
  name:
    'submission' | 'voting' | 'ratification' | 'enactment' | 'expiry' | 'drop';
  point: Point;
  state: 'reached' | 'current' | 'notReached' | 'ended';
  detail?: 'votingUntil' | 'votingClosed' | 'expected';
};
export function GovernanceActionSteps({
  record,
}: {
  record: GovernanceActionDetailRecord;
}) {
  const t = useFeatureTranslations('governanceActionDetail', english);
  const locale = useLocale();
  const { lifecycle: life, status } = record;
  const steps: Step[] = [
    { name: 'submission', point: life.submission, state: 'reached' },
  ];
  if (status === 'dropped')
    steps.push({ name: 'drop', point: life.drop, state: 'ended' });
  else {
    steps.push({
      name: 'voting',
      point: status === 'voting' ? life.votingDeadline : life.votingCloses,
      state: status === 'voting' ? 'current' : 'reached',
      detail: status === 'voting' ? 'votingUntil' : 'votingClosed',
    });
    if (status === 'expired')
      steps.push({ name: 'expiry', point: life.expiry, state: 'ended' });
    else {
      steps.push({
        name: 'ratification',
        point: life.ratification,
        state: status === 'voting' ? 'notReached' : 'reached',
      });
      steps.push({
        name: 'enactment',
        point: status === 'ratified' ? life.expectedEnactment : life.enactment,
        state:
          status === 'voting'
            ? 'notReached'
            : status === 'ratified'
              ? 'current'
              : 'reached',
        ...(status === 'ratified' ? { detail: 'expected' as const } : {}),
      });
    }
  }
  const pointText = (step: Step) => {
    if (step.state === 'notReached') return t('notReached');
    const date = step.point?.date
      ? new Intl.DateTimeFormat(locale, {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
          timeZone: 'UTC',
        }).format(new Date(step.point.date))
      : t('dateUnavailable');
    return t(step.detail ?? 'epochDate', {
      epoch: step.point?.epoch ?? t('epochUnavailable'),
      date,
    });
  };
  return (
    <section
      aria-labelledby="action-status-title"
      className="rounded-large border-border-subtle bg-surface-raised gap-space-4 p-space-6 flex min-w-0 flex-col border"
    >
      <h2 id="action-status-title" className="type-title-md">
        {t('status')}
      </h2>
      <ol aria-label={t('status')} className="m-0 list-none p-0">
        {steps.map((step, index) => (
          <li
            key={step.name}
            data-step={step.name}
            data-state={step.state}
            aria-current={step.state === 'current' ? 'step' : undefined}
            className="gap-space-3 relative flex min-w-0 pb-6 last:pb-0"
          >
            {index < steps.length - 1 && (
              <span
                aria-hidden="true"
                className="bg-border-subtle absolute start-[11px] top-6 bottom-0 w-0.5"
              />
            )}
            <span
              aria-hidden="true"
              className={cx(
                'relative flex size-6 shrink-0 items-center justify-center rounded-full border-2',
                step.state === 'reached'
                  ? 'border-action-primary bg-action-primary text-action-on-primary'
                  : step.state === 'current'
                    ? 'border-action-primary bg-surface-raised ring-action-primary/20 ring-4'
                    : step.state === 'ended'
                      ? 'border-text-secondary text-text-secondary rounded-small'
                      : 'border-border-control bg-surface-raised',
              )}
            >
              {step.state === 'reached'
                ? '✓'
                : step.state === 'ended'
                  ? '×'
                  : ''}
            </span>
            <div className="gap-space-1 flex min-w-0 flex-col">
              <h3 className="type-body-strong">
                {t(`step.${step.name}`)}
                <span className="sr-only">
                  {' '}
                  ·{' '}
                  {step.state === 'ended'
                    ? t(`step.${step.name}`)
                    : t(step.state)}
                </span>
              </h3>
              <p className="type-body-small text-text-secondary">
                {pointText(step)}
              </p>
              {step.name === 'voting' &&
                status === 'voting' &&
                life.votingDeadline?.epochsLeft !== null &&
                life.votingDeadline?.epochsLeft !== undefined && (
                  <p className="type-caption text-text-secondary">
                    {t('epochsLeft', {
                      count: Math.max(0, life.votingDeadline.epochsLeft),
                    })}
                  </p>
                )}
              {step.name === 'ratification' && status === 'ratified' && (
                <p className="type-body-small text-text-secondary">
                  {t('ratified')}
                </p>
              )}
              {step.name === 'expiry' && (
                <p className="type-body-small text-text-secondary">
                  {t(record.type === 'info' ? 'infoExpired' : 'expired')}
                </p>
              )}
              {step.name === 'drop' && (
                <p className="type-body-small text-text-secondary">
                  {t('dropped')}
                </p>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
