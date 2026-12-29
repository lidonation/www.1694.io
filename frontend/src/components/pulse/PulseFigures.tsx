'use client';
import { useId } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import type { PulseFiguresState } from './types';
import { FigureBar } from '@/components/figures/FigureBar';
import { Money } from '@/components/formatting/Money';
import { DateValue, TimeOfDay } from '@/components/formatting/Values';

export function PulseFigures({
  figures,
  error,
  stale,
}: PulseFiguresState & { stale: boolean }) {
  const t = useTranslations('pulse');
  const missing = '—';
  const format = useFormatter();
  const count = (n: number | undefined) =>
    n === undefined ? missing : format.number(n);
  const heading = useId();
  // The gateway counts every vote cast but not each choice; unknown choices are not drawn as zero.
  const votes = figures?.votes;
  const choicesKnown =
    !votes ||
    (votes.yes !== null && votes.no !== null && votes.abstain !== null);
  const choices = [
    { key: 'yes', label: 'figuresYes', tone: 'bg-status-success' },
    { key: 'no', label: 'figuresNo', tone: 'bg-status-danger' },
    { key: 'abstain', label: 'figuresAbstained', tone: 'bg-text-secondary' },
  ] as const;
  let caption = <>{t('figuresScope')}</>;
  if (!figures && error) caption = <>{t('figuresError')}</>;
  else if ((stale || error) && figures?.sourceUpdatedAt)
    caption = (
      <>
        {t('figuresAsOf')}{' '}
        <DateValue value={figures.sourceUpdatedAt} hideEpoch />{' '}
        <TimeOfDay value={figures.sourceUpdatedAt} />
      </>
    );
  return (
    <section aria-labelledby={heading} data-pulse-figures="">
      <h2 id={heading} className="type-label">
        {figures
          ? t('figuresHeading', { epoch: figures.epoch })
          : t('figuresUnknownHeading')}
      </h2>
      <p className="pulse-figures-caption type-caption text-text-secondary">
        {caption}
      </p>
      <div className="pulse-figure-cards mt-space-2 gap-space-2 lg:gap-space-3 grid grid-cols-3 lg:grid-cols-1">
        <section className="pulse-figure-card border-border-subtle bg-surface-raised rounded-large gap-space-1 p-space-2 lg:p-space-4 flex min-w-0 flex-col border">
          <h3 className="type-caption lg:type-label">{t('figuresVotes')}</h3>
          <p className="type-title-md tabular-nums">
            {count(figures?.votes.total)}
          </p>
          {choicesKnown && (
            <div className="gap-space-1 hidden flex-col lg:flex">
              {choices.map(({ key, label, tone }) => (
                <FigureBar
                  key={key}
                  label={t(label)}
                  value={votes?.[key] ?? 0}
                  total={votes?.total ?? 0}
                  tone={tone}
                />
              ))}
            </div>
          )}
        </section>
        <section className="pulse-figure-card border-border-subtle bg-surface-raised rounded-large gap-space-1 p-space-2 lg:p-space-4 flex min-w-0 flex-col border">
          <h3 className="type-caption lg:type-label">
            {t('figuresDelegations')}
          </h3>
          <p className="type-title-md tabular-nums">
            {count(figures?.delegations.count)}
          </p>
          <div className="type-body-small text-text-secondary gap-space-1 hidden flex-col lg:flex">
            {/* DReps and stake stay hidden until the gateway serves them. */}
            {figures?.delegations.dreps !== null && (
              <p>
                {figures
                  ? t('figuresToDreps', { count: figures.delegations.dreps })
                  : missing}
              </p>
            )}
            {figures?.delegations.lovelace !== null && (
              <p className="gap-x-space-1 flex flex-wrap">
                <span>{t('figuresNewlyDelegated')}</span>{' '}
                {figures ? (
                  <Money lovelace={figures.delegations.lovelace} />
                ) : (
                  missing
                )}
              </p>
            )}
          </div>
        </section>
        <section className="pulse-figure-card border-border-subtle bg-surface-raised rounded-large gap-space-1 p-space-2 lg:p-space-4 flex min-w-0 flex-col border">
          <h3 className="type-caption lg:type-label">{t('figuresNotes')}</h3>
          <p className="type-title-md tabular-nums">
            {count(figures?.notes.count)}
          </p>
          <p className="type-body-small text-text-secondary hidden lg:block">
            {figures
              ? t('figuresByDreps', { count: figures.notes.dreps })
              : missing}
          </p>
        </section>
      </div>
    </section>
  );
}
