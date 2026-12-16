'use client';

import { useLocale, useTranslations } from 'next-intl';
import { cx } from '@/components/ui/classes';
import { Icon, type IconName } from '@/components/ui/Icon';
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
// Past steps are tinted, steps still ahead are muted, and the step the action
// is at now (or ended on) is solid so the bar reads as progress at a glance.
type Tone = { fill: string; text: string };
const pastTones: Record<Step['state'], Tone> = {
  reached: { fill: 'bg-status-success-bg', text: 'text-status-success' },
  current: { fill: 'bg-action-primary', text: 'text-action-on-primary' },
  ended: { fill: 'bg-status-danger', text: 'text-surface-raised' },
  notReached: { fill: 'bg-surface-sunken', text: 'text-text-secondary' },
};
const focusTones: Record<Step['state'], Tone> = {
  ...pastTones,
  reached: { fill: 'bg-status-success', text: 'text-surface-raised' },
};
const marks: Partial<Record<Step['state'], IconName>> = {
  reached: 'check',
  current: 'circle',
  ended: 'x',
};
// Arrow shapes apply only when the steps sit side by side; stacked steps are
// plain rounded rows. The shape is mirrored for right-to-left text.
const arrow = {
  first:
    '@lg:rounded-none @lg:rounded-s-medium @lg:[clip-path:polygon(0_0,calc(100%_-_0.75rem)_0,100%_50%,calc(100%_-_0.75rem)_100%,0_100%)]',
  middle:
    '@lg:rounded-none @lg:[clip-path:polygon(0_0,calc(100%_-_0.75rem)_0,100%_50%,calc(100%_-_0.75rem)_100%,0_100%,0.75rem_50%)]',
  last: '@lg:rounded-none @lg:rounded-e-medium @lg:[clip-path:polygon(0_0,100%_0,100%_100%,0_100%,0.75rem_50%)]',
};

export function GovernanceActionSteps({
  record,
}: {
  record: GovernanceActionDetailRecord;
}) {
  const t = useTranslations('governanceActionDetail');
  const locale = useLocale();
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
  const focusIndex = steps.findLastIndex((s) => s.state !== 'notReached');
  const focus = steps[focusIndex];
  // The short line inside each step: time left while voting, otherwise when
  // the step happened or is expected. Steps still ahead show nothing.
  const stepLine = (step: Step) => {
    if (step.state === 'notReached') return null;
    if (step.detail === 'votingUntil' && typeof epochsLeft === 'number')
      return (
        <strong>{t('epochsLeft', { count: Math.max(0, epochsLeft) })}</strong>
      );
    // The date never breaks mid-way, so a narrow step wraps after the epoch.
    return t('epochDate', {
      epoch: step.point?.epoch ?? 'none',
      date: (
        longDateValue(step.point?.date, locale) ?? t('dateUnavailable')
      ).replace(/\s/g, '\u00a0'),
    });
  };
  // One plain sentence under the bar saying what the current step means.
  const note = () => {
    if (focus.name === 'drop') return t('dropped');
    if (focus.name === 'expiry')
      return t(record.type === 'info' ? 'infoExpired' : 'expired');
    if (status === 'ratified') return `${t('ratified')} ${pointText(focus)}`;
    if (status === 'voting') return pointText(focus);
    return null;
  };
  const noteText = note();
  return (
    <section
      aria-labelledby="action-status-title"
      className="rounded-large border-border-subtle bg-surface-raised gap-space-3 p-space-4 sm:p-space-6 @container flex min-w-0 flex-col border"
    >
      <h2 id="action-status-title" className="type-title-md">
        {t('status')}
      </h2>
      <ol
        role="list"
        aria-labelledby="action-status-title"
        className="gap-space-1 m-0 flex list-none flex-col p-0 @lg:grid @lg:auto-cols-fr @lg:grid-flow-col"
      >
        {steps.map((step, index) => {
          let shape = arrow.middle;
          if (index === 0) shape = arrow.first;
          else if (index === steps.length - 1) shape = arrow.last;
          const tone = (index === focusIndex ? focusTones : pastTones)[
            step.state
          ];
          return (
            <li
              key={step.name}
              data-step={step.name}
              data-state={step.state}
              aria-current={step.state === 'current' ? 'step' : undefined}
              className={cx(
                'px-space-4 py-space-2 @lg:py-space-3 relative isolate min-w-0',
                index > 0 && '@lg:ps-space-6',
                tone.text,
              )}
            >
              <span
                aria-hidden="true"
                className={cx(
                  'rounded-medium absolute inset-0 -z-10 rtl:-scale-x-100',
                  tone.fill,
                  shape,
                )}
              />
              <h3 className="type-body-strong @lg:type-caption-strong @2xl:type-body-strong gap-space-1 flex items-start">
                {marks[step.state] && (
                  <span
                    aria-hidden="true"
                    className={cx(
                      'flex h-[1lh] shrink-0 items-center',
                      step.state === 'current' && '[&>svg]:fill-current',
                    )}
                  >
                    <Icon name={marks[step.state]} size={16} />
                  </span>
                )}
                <span className="min-w-0 wrap-anywhere hyphens-auto">
                  {t(`step.${step.name}`)}
                </span>
                {/* An ended step's name already states its outcome. */}
                {step.state !== 'ended' && (
                  <span className="sr-only"> · {t(step.state)}</span>
                )}
              </h3>
              {step.state !== 'notReached' && (
                <p className="type-caption m-0">{stepLine(step)}</p>
              )}
            </li>
          );
        })}
      </ol>
      {noteText && (
        <p data-step-note className="type-body-small text-text-secondary m-0">
          {noteText}
        </p>
      )}
    </section>
  );
}
