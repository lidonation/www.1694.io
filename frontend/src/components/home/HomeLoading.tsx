'use client';

import { useTranslations } from 'next-intl';
import {
  ActiveDRepsFigure,
  VotingPowerFigure,
  MetricRow,
  MetricsSource,
} from '@/components/metrics/GovernanceFigures';
import { Skeleton } from '@/components/ui/LoadingPlaceholder';
import {
  PlaceholderPanel,
  TimelineSkeleton,
} from '@/components/ui/ShapedLoader';
import './panels.css';

export function HomeLoading({ label }: { label: string }) {
  const t = useTranslations('homeOpening');
  return (
    <div className="py-space-8" data-route-skeleton="home">
      <h1 className="sr-only">{label}</h1>
      <p role="status" className="sr-only">
        {label}
      </p>
      <div aria-hidden="true" aria-busy="true">
        <div className="home-opening gap-space-6 grid min-w-0 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-7">
            {/* Reserve hero blocks while fonts download; invisible copy must not reflow them. */}
            <div
              className="type-title-2xl bg-border-subtle rounded-small h-30 max-w-[676px] overflow-hidden wrap-anywhere lg:h-42"
              data-loading-slot="home-title"
            >
              <span className="invisible">{t('title')}</span>
            </div>
            <div className="type-body-large mt-space-4 bg-border-subtle rounded-small h-14 max-w-[620px] overflow-hidden">
              <span className="invisible">{t('sentence')}</span>
            </div>
            <div
              className="mt-space-5 gap-space-3 flex min-w-0 flex-col sm:flex-row"
              data-loading-slot="home-search"
            >
              <Skeleton className="rounded-pill h-10 w-full max-w-[460px]" />
              <Skeleton className="rounded-pill h-10 w-full sm:w-24" />
            </div>
            <div className="mt-space-4 gap-x-space-6 gap-y-space-3 flex flex-wrap">
              {[t('browse'), t('about')].map((text) => (
                <div
                  key={text}
                  className="type-label bg-border-subtle rounded-small"
                >
                  <span className="invisible">{text}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="min-w-0 lg:col-span-5">
            <div
              className="bg-surface-raised border-border-subtle rounded-large p-space-5 min-w-0 border [&_.items-baseline]:items-center [&_dd>.h-7]:h-[26px]"
              data-loading-slot="home-outlook"
            >
              <div className="type-title-sm mb-space-4 bg-border-subtle rounded-small">
                <span className="invisible">{t('outlook')}</span>
              </div>
              <div className="divide-border-subtle [&>div]:py-space-4 flex flex-col divide-y [&>div:first-child]:pt-0">
                <div>
                  <ActiveDRepsFigure loading />
                  <Skeleton className="mt-space-2 h-4 w-12" />
                </div>
                <VotingPowerFigure loading />
                <div>
                  <dl>
                    <MetricRow label={t('actions')} loading>
                      —
                    </MetricRow>
                  </dl>
                </div>
                <div>
                  <dl>
                    <MetricRow label={t('treasury')} loading>
                      —
                    </MetricRow>
                  </dl>
                </div>
              </div>
              <div className="mt-space-4 gap-space-2 flex flex-col items-start">
                <MetricsSource loading now={0} />
                <Skeleton className="h-4 w-56 max-w-full" />
                <Skeleton className="mt-space-3 rounded-pill h-10 w-36" />
              </div>
            </div>
          </div>
        </div>
        <div className="home-panels">
          <PlaceholderPanel className="min-h-28" />
          <div className="home-lower-columns gap-space-8 grid min-w-0">
            <div>
              <Skeleton className="mb-space-4 h-10 w-48" />
              <TimelineSkeleton />
            </div>
            <div className="gap-space-4 grid content-start">
              <Skeleton className="h-10 w-40" />
              <PlaceholderPanel />
              <PlaceholderPanel />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
