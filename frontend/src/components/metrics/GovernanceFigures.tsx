'use client';
import { Money } from '@/components/formatting/Money';
import { DateValue } from '@/components/formatting/Values';

import { useFormatter, useTranslations } from 'next-intl';
import type { Metrics, MetricsFreshness } from '../../../types/commonTypes';
import { Skeleton } from '@/components/ui/LoadingPlaceholder';
import { Badge } from '@/components/ui/Badge';
import { NetworkLabel } from '@/components/ui/NetworkLabel';
import { cx } from '@/components/ui/classes';
import { statusClasses } from '@/components/ui/statusClasses';
import { CONFIGURED_NETWORK } from '@/constants/urls';

export type PhoneFold = 'open' | 'closed';

/** Below 768 px a closed fold is out of the layout and the accessibility tree. */
export const phoneFoldClass = (fold?: PhoneFold) =>
  fold === 'closed' && 'max-md:hidden';

export function MetricValue({
  loading,
  children,
}: {
  loading?: boolean;
  children: React.ReactNode;
}) {
  return loading ? (
    <Skeleton className="h-7 w-28" />
  ) : (
    <span className="type-title-sm text-text-primary tabular-nums">
      {children}
    </span>
  );
}

export function MetricRow({
  label,
  loading,
  children,
}: {
  label: string;
  loading?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="gap-x-space-4 gap-y-space-1 flex flex-wrap items-baseline justify-between">
      <dt className="type-body text-text-secondary min-w-0 wrap-anywhere">
        {label}
      </dt>
      <dd className="min-w-0">
        <MetricValue loading={loading}>{children}</MetricValue>
      </dd>
    </div>
  );
}

export function shortAda(value: number | null | undefined) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0)
    return '—';
  return <Money value={value} context="headline" />;
}

/** Formats a count, or a dash when the count is unknown. */
export function formatCount(
  value: number | null | undefined,
  format: ReturnType<typeof useFormatter>,
) {
  return typeof value === 'number' && Number.isFinite(value)
    ? format.number(value)
    : '—';
}

export function ActiveDRepsFigure({
  metrics,
  loading,
}: {
  metrics?: Metrics;
  loading?: boolean;
}) {
  const t = useTranslations('homeOpening');
  const format = useFormatter();
  const active = metrics?.totalActiveDReps;
  const registered = metrics?.totalRegisteredDReps;
  const known = typeof active === 'number' && typeof registered === 'number';
  // With no registered DReps there is no meaningful share to show.
  const share =
    known && registered > 0
      ? Math.min(100, Math.max(0, (active / registered) * 100))
      : null;
  return (
    <div className="gap-space-2 flex flex-col">
      <dl>
        <MetricRow label={t('active')} loading={loading}>
          {known
            ? `${formatCount(active, format)} / ${formatCount(registered, format)}`
            : '—'}
        </MetricRow>
      </dl>
      {loading ? (
        <Skeleton className="h-2 w-full" />
      ) : (
        <>
          <div
            aria-hidden="true"
            className="bg-border-subtle rounded-pill h-2 overflow-hidden"
          >
            <div
              className="bg-action-primary h-full"
              style={{ width: `${share ?? 0}%` }}
            />
          </div>
          <p className="type-caption text-text-secondary text-end tabular-nums">
            {share === null
              ? '—'
              : format.number(share / 100, {
                  style: 'percent',
                  maximumFractionDigits: 0,
                })}
          </p>
        </>
      )}
    </div>
  );
}

const parts = [
  ['delegatedToDReps', 'delegated', 'bg-action-primary'],
  ['alwaysAbstain', 'abstain', 'bg-border-control'],
  ['alwaysNoConfidence', 'noConfidence', 'bg-accent-text'],
] as const;

export function VotingPowerFigure({
  metrics,
  loading,
  breakdownFold,
}: {
  metrics?: Metrics;
  loading?: boolean;
  breakdownFold?: PhoneFold;
}) {
  const t = useTranslations('homeOpening');
  const format = useFormatter();
  const power = metrics?.votingPower;
  const sum = power ? parts.reduce((value, [key]) => value + power[key], 0) : 0;
  const valid =
    power &&
    parts.every(([key]) => Number.isFinite(power[key]) && power[key] >= 0) &&
    Number.isFinite(sum);
  return (
    <div className="gap-space-2 flex flex-col">
      <dl>
        <MetricRow label={t('voting')} loading={loading}>
          {shortAda(power?.total)}
        </MetricRow>
      </dl>
      <div
        data-voting-breakdown=""
        data-phone-fold={breakdownFold}
        className={cx(
          'gap-space-2 flex flex-col',
          phoneFoldClass(breakdownFold),
        )}
      >
        {loading ? (
          <Skeleton className="h-2 w-full" />
        ) : (
          <div
            aria-hidden="true"
            className="bg-border-subtle rounded-pill flex h-2 overflow-hidden"
          >
            {parts.map(([key, , colour]) => (
              <span
                key={key}
                data-voting-segment={key}
                className={colour}
                style={{
                  width: `${valid && sum > 0 ? (power[key] / sum) * 100 : 0}%`,
                }}
              />
            ))}
          </div>
        )}
        <dl className="gap-space-1 flex flex-col">
          {parts.map(([key, label, colour]) => (
            <div
              key={key}
              className="type-body-small text-text-secondary gap-x-space-3 gap-y-space-1 flex flex-wrap items-baseline justify-between"
            >
              <dt className="gap-space-2 flex min-w-0 items-baseline">
                <span
                  aria-hidden="true"
                  className={`size-2 shrink-0 ${colour}`}
                />
                <span className="wrap-anywhere">
                  {t(label)}
                  {loading ? null : (
                    <>
                      {' '}
                      ·{' '}
                      {valid
                        ? format.number(power[key] / (sum || 1), {
                            style: 'percent',
                            maximumFractionDigits: 0,
                          })
                        : '—'}
                    </>
                  )}
                </span>
              </dt>
              <dd className="text-text-primary tabular-nums">
                {loading ? (
                  <Skeleton className="h-5 w-20" />
                ) : (
                  shortAda(valid ? power[key] : null)
                )}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

export function MetricsSource({
  metrics,
  loading,
  stale,
  now,
}: {
  metrics?: MetricsFreshness;
  loading?: boolean;
  stale?: boolean;
  now: number;
}) {
  const t = useTranslations('homeOpening');
  const updatedAt = metrics?.updatedAt ? Date.parse(metrics.updatedAt) : NaN;
  const epoch = typeof metrics?.epoch === 'number' ? metrics.epoch : null;
  const dated =
    metrics?.updatedAt && Number.isFinite(updatedAt) && updatedAt <= now;
  const line = (
    <>
      <div className="gap-space-2 flex flex-wrap items-center">
        <span className="type-caption text-text-secondary">{t('source')}</span>
        <NetworkLabel network={CONFIGURED_NETWORK} />
        {stale ? <Badge kind="warning">{t('stale')}</Badge> : null}
      </div>
      {loading ? null : (
        <p className="type-caption text-text-secondary">
          {dated && epoch !== null ? (
            <DateValue value={metrics.updatedAt} epoch={epoch} now={now} />
          ) : (
            `${epoch === null ? t('unknownEpoch') : t('epochLabel', { epoch })} · ${t('unknownUpdate')}`
          )}
        </p>
      )}
    </>
  );
  if (!stale) return line;
  return (
    <div
      data-stale
      className={cx(
        statusClasses.warning,
        'gap-x-space-3 gap-y-space-1 px-space-3 py-space-2 rounded-small flex flex-wrap items-center border',
      )}
    >
      {line}
    </div>
  );
}
