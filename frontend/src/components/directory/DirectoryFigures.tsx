'use client';

import { Money } from '@/components/formatting/Money';
import { LiveStakeObservation } from '@/components/formatting/LiveStakeObservation';
import { useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { useRememberedView } from '@/hooks/useSettings';
import { directoryFiguresSetting } from '@/lib/settings/definitions';
import { useGetMetricsQuery } from '@/hooks/useGetMetricsQuery';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/LoadingPlaceholder';
import { cx } from '@/components/ui/classes';
import {
  ActiveDRepsFigure,
  MetricRow,
  MetricValue,
  VotingPowerFigure,
  formatCount,
  phoneFoldClass,
  type PhoneFold,
} from '@/components/metrics/GovernanceFigures';
import type { Metrics } from '../../../types/commonTypes';

const TURNOUT_WINDOW_EPOCHS = 6;
const tiers = [
  ['top10', 10],
  ['top25', 25],
  ['top50', 50],
  ['top100', 100],
] as const;

const isShare = (value: unknown): value is number =>
  typeof value === 'number' && value >= 0 && value <= 100;

const figure = 'py-space-4 border-border-subtle break-inside-avoid';
const caption = 'type-caption text-text-secondary';

function ConcentrationFigure({
  metrics,
  loading,
}: {
  metrics?: Metrics;
  loading: boolean;
}) {
  const t = useTranslations('directory');
  const format = useFormatter();
  const shares = metrics?.votingPowerConcentration;
  return (
    <div className="gap-space-2 flex flex-col">
      <div className="gap-space-1 flex flex-col">
        <div className="gap-x-space-4 gap-y-space-1 flex flex-wrap items-baseline justify-between">
          <p className="type-body text-text-secondary min-w-0 wrap-anywhere">
            {t('concentration')}
          </p>
          {loading || shares ? null : <MetricValue>—</MetricValue>}
        </div>
        <p className={caption}>{t('concentrationNote')}</p>
      </div>
      {loading || shares ? (
        <dl className="gap-space-2 flex flex-col">
          {tiers.map(([key, count]) => {
            const share = shares?.[key];
            return (
              <div
                key={key}
                className="type-body-small text-text-secondary gap-space-3 flex items-center"
              >
                <dt className="min-w-14 shrink-0">{t('top', { count })}</dt>
                <dd className="gap-space-3 flex min-w-0 flex-1 items-center">
                  {loading ? (
                    <Skeleton className="h-3 w-full" />
                  ) : (
                    <>
                      <span
                        aria-hidden="true"
                        className="bg-border-subtle rounded-pill h-2 min-w-0 flex-1 overflow-hidden"
                      >
                        <span
                          data-concentration-bar={key}
                          className="bg-action-primary block h-full"
                          style={{ width: `${isShare(share) ? share : 0}%` }}
                        />
                      </span>
                      <span className="text-text-primary min-w-10 text-end tabular-nums">
                        {isShare(share)
                          ? format.number(share / 100, {
                              style: 'percent',
                              maximumFractionDigits: 0,
                            })
                          : '—'}
                      </span>
                    </>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
      ) : null}
    </div>
  );
}

export function DirectoryFigures() {
  const t = useTranslations('directory');
  const live = useTranslations('liveStakeObservation');
  const format = useFormatter();
  const {
    metrics,
    isMetricsLoading: loading,
    isMetricsError: error,
  } = useGetMetricsQuery('directory');
  const [open, setOpen] = useRememberedView(directoryFiguresSetting);
  const data = error || loading ? undefined : metrics;
  const fold: PhoneFold = open ? 'open' : 'closed';
  const turnout = data?.drepTurnout?.percentage;
  return (
    <div className="flex min-w-0 flex-col">
      {loading ? (
        <p role="status" className="sr-only">
          {t('figuresLoading')}
        </p>
      ) : null}
      <div
        aria-busy={loading}
        className="border-border-subtle before:bg-accent gap-x-space-7 relative border-t before:absolute before:-top-0.5 before:h-0.75 before:w-10 md:columns-2 lg:grid lg:columns-auto lg:grid-cols-3 lg:grid-rows-[auto_auto_1fr]"
      >
        <div data-figure="active" className={cx(figure, 'lg:col-start-1')}>
          <ActiveDRepsFigure metrics={data} loading={loading} />
        </div>
        <div
          data-figure="voting"
          className={cx(
            figure,
            'border-t lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:border-t-0',
          )}
        >
          <VotingPowerFigure
            metrics={data}
            loading={loading}
            breakdownFold={fold}
          />
        </div>
        <div
          data-figure="concentration"
          data-phone-fold={fold}
          className={cx(
            figure,
            'border-t md:break-before-column md:border-t-0 lg:col-start-3 lg:row-span-3 lg:row-start-1',
            phoneFoldClass(fold),
          )}
        >
          <ConcentrationFigure metrics={data} loading={loading} />
        </div>
        <div
          data-figure="addresses"
          data-phone-fold={fold}
          className={cx(
            figure,
            'border-t lg:col-start-1 lg:row-start-2',
            phoneFoldClass(fold),
          )}
        >
          <dl>
            <MetricRow label={t('addresses')} loading={loading}>
              {formatCount(data?.totalRegisteredStakeAddresses, format)}
            </MetricRow>
          </dl>
        </div>
        <div
          data-figure="turnout"
          data-phone-fold={fold}
          className={cx(
            figure,
            'border-t lg:col-start-1 lg:row-start-3',
            phoneFoldClass(fold),
          )}
        >
          <dl>
            <MetricRow label={t('turnout')} loading={loading}>
              {isShare(turnout)
                ? format.number(turnout / 100, {
                    style: 'percent',
                    maximumFractionDigits: 0,
                  })
                : '—'}
            </MetricRow>
          </dl>
          <p className={cx(caption, 'mt-space-1')}>
            {t('turnoutNote', { epochs: TURNOUT_WINDOW_EPOCHS })}
          </p>
        </div>
      </div>
      <div
        data-figure="live-stake"
        data-phone-fold={fold}
        className={cx(figure, 'border-t', phoneFoldClass(fold))}
      >
        <dl>
          <MetricRow label={live('networkTotal')} loading={loading}>
            {data?.totalLiveStakeAsOf && data.totalLiveStake !== null ? (
              <Money value={data.totalLiveStake} context="headline" />
            ) : (
              '—'
            )}
          </MetricRow>
        </dl>
        <LiveStakeObservation asOf={data?.totalLiveStakeAsOf} />
        {data?.totalLiveStakeAlwaysAbstainSnapshot && (
          <p className={caption}>
            {live('mixedTotal', {
              epoch: data.totalLiveStakeAlwaysAbstainSnapshot.epoch,
            })}
          </p>
        )}
      </div>
      <div className="border-border-subtle py-space-2 border-t md:hidden">
        <Button
          variant="text"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {t(open ? 'showFewer' : 'showAll')}
        </Button>
      </div>
    </div>
  );
}
