'use client';

import { useId, useState, type ReactNode } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { cx, raisedPanel } from '@/components/ui/classes';
import type {
  FooterContribution,
  FooterContributions,
  FooterMetric,
} from './footerContributions';

type MetricValue = FooterMetric<ReactNode>;

const cardOrder = ['translations', 'sponsorship'] as const;
type CardKey = (typeof cardOrder)[number];
const wrappingButton =
  '[&>button]:h-auto [&>button]:min-h-11 [&>button]:max-w-full [&>button]:py-space-2 [&>button]:whitespace-normal';

function isUnavailable(metric: MetricValue) {
  return (
    metric.state === 'unavailable' ||
    (metric.state === 'stale' &&
      !Number.isFinite(Date.parse(metric.observedAt)))
  );
}

function checkedAt(metric: MetricValue) {
  return 'observedAt' in metric && metric.observedAt
    ? Date.parse(metric.observedAt)
    : NaN;
}

function CheckTime({ metric }: { metric: MetricValue }) {
  const t = useTranslations('footer.contribution');
  const format = useFormatter();
  const timestamp = checkedAt(metric);
  if (!Number.isFinite(timestamp)) return null;

  return (
    <time
      className="type-caption text-text-secondary block"
      dateTime={new Date(timestamp).toISOString()}
    >
      {t(metric.state === 'stale' ? 'stale' : 'checked', {
        time: format.dateTime(timestamp, {
          dateStyle: 'medium',
          timeStyle: 'short',
        }),
      })}
    </time>
  );
}

function Metric({
  metric,
  headline = false,
  showCheckTime = true,
}: {
  metric: MetricValue;
  headline?: boolean;
  showCheckTime?: boolean;
}) {
  const t = useTranslations('footer.contribution');
  const displayValue =
    'value' in metric && !isUnavailable(metric)
      ? metric.value
      : t(metric.state === 'loading' ? 'loading' : 'unavailable');

  return (
    <div>
      <dt>{metric.label}</dt>
      <dd
        aria-live="polite"
        className={cx(
          headline ? 'type-title-lg min-h-8' : 'font-semibold',
          'text-text-primary',
        )}
      >
        {displayValue}
        {showCheckTime && <CheckTime metric={metric} />}
      </dd>
    </div>
  );
}

function ContributionCard({
  kind,
  card,
}: {
  kind: CardKey;
  card: FooterContribution;
}) {
  const t = useTranslations('footer.contribution');
  const title = t(`${kind}.title`);
  const action = t(`${kind}.action`);
  const [refreshState, setRefreshState] = useState<
    'idle' | 'pending' | 'failed'
  >('idle');
  const unavailable =
    refreshState === 'failed' ||
    isUnavailable(card.headline) ||
    card.groups?.some(({ metrics }) => metrics.some(isUnavailable));
  const breakdown = card.groups?.flatMap(({ metrics }) => metrics) ?? [];
  // The wallet balance is fetched separately from the transaction totals.
  const [first] = breakdown;
  const timestamp = first ? checkedAt(first) : NaN;
  const sharedCheck =
    breakdown.length > 1 &&
    Number.isFinite(timestamp) &&
    breakdown.every(
      (metric) =>
        metric.state === first.state && checkedAt(metric) === timestamp,
    )
      ? first
      : undefined;

  async function refresh() {
    if (!card.onRefresh || refreshState === 'pending') return;
    setRefreshState('pending');
    try {
      await card.onRefresh();
      setRefreshState('idle');
    } catch {
      setRefreshState('failed');
    }
  }

  return (
    <article
      className={cx(
        raisedPanel,
        'gap-space-4 flex flex-col [overflow-wrap:anywhere]',
      )}
    >
      <h3 className="type-title-sm text-text-primary">{title}</h3>
      <div className="type-body-small space-y-space-3">
        <dl>
          <Metric metric={card.headline} headline />
        </dl>
        {card.description && <p>{card.description}</p>}
        {card.groups?.map(({ label, metrics }) => (
          <div key={label}>
            <h4 className="type-label text-text-primary">{label}</h4>
            <dl className="mt-space-1 gap-x-space-4 gap-y-space-1 grid grid-cols-2">
              {metrics.map((metric) => (
                <Metric
                  key={metric.label}
                  metric={metric}
                  showCheckTime={!sharedCheck}
                />
              ))}
            </dl>
          </div>
        ))}
      </div>
      <div className="space-y-space-2 mt-auto">
        {(sharedCheck || card.onRefresh) && (
          <div className="type-body-small">
            <div className="gap-x-space-2 flex flex-wrap items-center">
              {sharedCheck && (
                <div aria-live="polite">
                  <CheckTime metric={sharedCheck} />
                </div>
              )}
              {card.onRefresh && (
                <div
                  className={cx('ms-auto max-w-full min-w-0', wrappingButton)}
                >
                  <Button
                    variant="text"
                    type="button"
                    aria-disabled={refreshState === 'pending'}
                    onClick={refresh}
                  >
                    {refreshState === 'pending'
                      ? t('loading')
                      : t(unavailable ? 'retry' : 'refresh', { card: title })}
                  </Button>
                </div>
              )}
            </div>
            {card.onRefresh && (
              <div aria-live="polite">
                {refreshState === 'failed' && t('refreshFailed')}
              </div>
            )}
          </div>
        )}
        <div className={wrappingButton}>
          <Modal
            title={action}
            trigger={
              <Button type="button" fullWidth>
                {action}
              </Button>
            }
          >
            {card.dialog}
          </Modal>
        </div>
      </div>
    </article>
  );
}

export function FooterContributionRow({
  contributions,
}: {
  contributions: FooterContributions;
}) {
  const titleId = useId();
  const t = useTranslations('footer.contribution');
  const visible = cardOrder.flatMap((kind) => {
    const card = contributions[kind];
    return card ? [{ kind, card }] : [];
  });
  if (visible.length === 0 && !contributions.feedback) return null;

  return (
    <section
      aria-labelledby={titleId}
      className="border-border-subtle mt-space-5 space-y-space-3 pt-space-5 border-t"
    >
      <h2 id={titleId} className="type-title-sm text-text-primary">
        {t('title')}
      </h2>
      <div className="gap-space-4 grid grid-cols-1 lg:grid-cols-[repeat(auto-fit,minmax(0,1fr))]">
        {visible.map(({ kind, card }) => (
          <ContributionCard key={kind} kind={kind} card={card} />
        ))}
        {contributions.feedback}
      </div>
    </section>
  );
}
