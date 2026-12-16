'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useRef } from 'react';
import { cx } from '@/components/ui/classes';
import { Icon, type IconName } from '@/components/ui/Icon';
import { InfoBubble } from '@/components/ui/InfoBubble';
import { longDateValue } from '@/lib/valueFormatters';
import type { GovernanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';

type Point = GovernanceActionDetailRecord['lifecycle']['submission'] | null;
type Step = {
  name:
    'submission' | 'voting' | 'ratification' | 'enactment' | 'expiry' | 'drop';
  point: Point;
  state: 'reached' | 'current' | 'notReached' | 'ended';
  detail?: 'votingUntil' | 'votingClosed' | 'expected';
};
const markClasses: Record<Step['state'], string> = {
  reached: 'border-status-success bg-status-success-bg text-status-success',
  current: 'border-action-primary bg-action-primary text-action-on-primary',
  ended: 'border-status-danger bg-status-danger-bg text-status-danger',
  notReached: 'border-border-control bg-surface-raised',
};
const marks: Partial<Record<Step['state'], IconName>> = {
  reached: 'check',
  current: 'circle',
  ended: 'x',
};

export function GovernanceActionSteps({
  record,
}: {
  record: GovernanceActionDetailRecord;
}) {
  const t = useTranslations('governanceActionDetail');
  const locale = useLocale();
  const cardRef = useRef<HTMLElement>(null);
  const { lifecycle: life, status } = record;
  const epochsLeft = life.votingDeadline?.epochsLeft;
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
      let enactmentState: Step['state'] = 'reached';
      if (status === 'voting') enactmentState = 'notReached';
      else if (status === 'ratified') enactmentState = 'current';
      steps.push({
        name: 'enactment',
        point: status === 'ratified' ? life.expectedEnactment : life.enactment,
        state: enactmentState,
        ...(status === 'ratified' ? { detail: 'expected' as const } : {}),
      });
    }
  }
  const pointText = (step: Step) => {
    if (step.state === 'notReached') return t('notReached');
    return t(step.detail ?? 'epochDate', {
      epoch: step.point?.epoch ?? 'none',
      date: longDateValue(step.point?.date, locale) ?? t('dateUnavailable'),
    });
  };
  const renderDetails = (step: Step) => (
    <>
      {pointText(step)}
      {step.name === 'voting' &&
        status === 'voting' &&
        typeof epochsLeft === 'number' && (
          <span className="mt-space-1 block">
            {t('epochsLeft', { count: Math.max(0, epochsLeft) })}
          </span>
        )}
      {step.name === 'ratification' && status === 'ratified' && (
        <span className="mt-space-1 block">{t('ratified')}</span>
      )}
      {step.name === 'expiry' && (
        <span className="mt-space-1 block">
          {t(record.type === 'info' ? 'infoExpired' : 'expired')}
        </span>
      )}
      {step.name === 'drop' && (
        <span className="mt-space-1 block">{t('dropped')}</span>
      )}
    </>
  );
  return (
    <section
      ref={cardRef}
      aria-labelledby="action-status-title"
      className="rounded-large border-border-subtle bg-surface-raised gap-space-3 p-space-4 sm:p-space-6 @container flex min-w-0 flex-col border"
    >
      <h2 id="action-status-title" className="type-title-md">
        {t('status')}
      </h2>
      <ol
        role="list"
        aria-labelledby="action-status-title"
        className="m-0 grid list-none auto-cols-fr grid-flow-col p-0 [@media(scripting:none)]:hidden"
      >
        {steps.map((step, index) => (
          <li
            key={step.name}
            data-step={step.name}
            data-state={step.state}
            aria-current={step.state === 'current' ? 'step' : undefined}
            className="relative min-w-0"
          >
            {index < steps.length - 1 && (
              <span
                aria-hidden="true"
                className="text-border-control pointer-events-none absolute end-0 top-0 flex h-6 translate-x-1/2 items-center rtl:-translate-x-1/2 rtl:rotate-180"
              >
                <Icon name="chevron-right" size={16} />
              </span>
            )}
            <div className="gap-x-space-1 @2xl:gap-x-space-2 grid grid-cols-[auto_auto] items-center justify-center @2xl:grid-cols-[auto_minmax(0,max-content)_auto]">
              <span
                aria-hidden="true"
                className={cx(
                  'col-start-1 row-start-1 flex size-5 items-center justify-center rounded-full border-2',
                  markClasses[step.state],
                )}
              >
                {marks[step.state] && (
                  <Icon name={marks[step.state]} size={16} />
                )}
              </span>
              <h3 className="type-caption-strong @2xl:type-body-strong col-span-2 row-start-2 text-center wrap-anywhere @2xl:col-span-1 @2xl:col-start-2 @2xl:row-start-1 @2xl:text-start">
                {t(`step.${step.name}`)}
                {/* An ended step's name already states its outcome. */}
                {step.state !== 'ended' && (
                  <span className="sr-only"> · {t(step.state)}</span>
                )}
              </h3>
              <InfoBubble
                label={t(`step.${step.name}`)}
                title={t(`step.${step.name}`)}
                cardRef={cardRef}
              >
                {renderDetails(step)}
              </InfoBubble>
            </div>
          </li>
        ))}
      </ol>
      <noscript>
        <dl className="gap-space-3 grid">
          {steps.map((step) => (
            <div key={step.name}>
              <dt className="type-body-strong">{t(`step.${step.name}`)}</dt>
              <dd className="type-body-small">{renderDetails(step)}</dd>
            </div>
          ))}
        </dl>
      </noscript>
    </section>
  );
}
