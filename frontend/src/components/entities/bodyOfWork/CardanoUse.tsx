'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { ChartDataTable } from '@/components/charts/ChartDataTable';
import { cx, focusRing, raisedPanel } from '@/components/ui/classes';
import { Link } from '@/components/ui/Link';
import type {
  AwardWork,
  EntityBodyOfWork,
  WorkApp,
  WorkAward,
} from '@/lib/entityBodyOfWork';
import { useEntityDate } from '../useEntityDate';
import { WorkAwards } from './WorkAwards';
import { WorkSection } from './WorkSection';

type Point = WorkApp['trend'][number];
const GUIDES = 'https://cardano.org/docs/get-involved';
const width = 600;
const height = 120;

/** The 30-day figure at each snapshot. A snapshot that did not list the app is a gap, never zero. */
function TrendLine({ trend, highest }: { trend: Point[]; highest: number }) {
  const from = Date.parse(trend[0].on);
  const span = Date.parse(trend[trend.length - 1].on) - from || 1;
  const point = ({ on, transactions }: Point) =>
    transactions === null
      ? null
      : `${(((Date.parse(on) - from) / span) * width).toFixed(1)},${(
          height -
          (transactions / highest) * height
        ).toFixed(1)}`;
  const points = trend.map(point);
  const path = points
    .map(
      (at, i) =>
        at &&
        `${points[i - 1] ? 'L' : 'M'}${at}${points[i - 1] || points[i + 1] ? '' : 'h0.1'}`,
    )
    .filter(Boolean)
    .join(' ');
  return (
    <svg
      aria-hidden="true"
      data-work-trend
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className="border-border-subtle h-32 w-full overflow-visible border-y"
    >
      <path
        d={path}
        fill="none"
        stroke="var(--data-1)"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function Trend({ app, name }: { app: WorkApp; name: string }) {
  const t = useTranslations('entityBodyOfWork.use');
  const format = useFormatter();
  const date = useEntityDate();
  const listed = app.trend.filter(
    (point): point is { on: string; transactions: number } =>
      point.transactions !== null,
  );
  if (listed.length < 2) return null;
  const first = listed[0];
  const last = listed[listed.length - 1];
  const peak = listed.reduce((a, b) =>
    b.transactions > a.transactions ? b : a,
  );
  const title = t('trend');
  return (
    <div className="gap-space-2 flex min-w-0 flex-col">
      <p className="type-label">{title}</p>
      <TrendLine trend={app.trend} highest={Math.max(1, peak.transactions)} />
      <p className="type-body-small text-text-secondary">
        {t('trendText', {
          first: format.number(first.transactions),
          from: date(first.on),
          last: format.number(last.transactions),
          to: date(last.on),
          peak: format.number(peak.transactions),
          peakOn: date(peak.on),
        })}
      </p>
      <details className="type-body-small">
        <summary
          className={cx(
            'text-action-primary py-space-2 w-fit cursor-pointer underline',
            focusRing,
          )}
        >
          {t('numbers')}
          <span className="sr-only">{`: ${name}`}</span>
        </summary>
        <ChartDataTable
          caption={`${title}: ${name}`}
          minWidth={280}
          rows={app.trend.toReversed()}
          rowKey={(row) => row.on}
          columns={[
            { key: 'on', header: t('snapshot'), cell: (row) => date(row.on) },
            {
              key: 'transactions',
              header: t('last30'),
              align: 'end',
              mono: true,
              cell: (row) =>
                row.transactions === null
                  ? t('notListed')
                  : format.number(row.transactions),
            },
          ]}
        />
      </details>
    </div>
  );
}

function AppCard({
  app,
  workOf,
}: {
  app: WorkApp;
  workOf: (award: WorkAward) => AwardWork[];
}) {
  const t = useTranslations('entityBodyOfWork.use');
  const format = useFormatter();
  const name = app.name ?? app.label;
  const figure = (label: string, value: string) => (
    <div className="gap-space-1 flex min-w-0 flex-col-reverse justify-end">
      <dt className="type-body-small text-text-secondary">{label}</dt>
      <dd className="type-title-md tabular-nums">{value}</dd>
    </div>
  );
  return (
    <li
      data-work-app={app.label}
      className={cx(raisedPanel, 'gap-space-4 flex flex-col')}
    >
      <h3 className="type-title-sm" translate="no" lang="und">
        {name}
      </h3>
      {app.shared && <p className="type-body-small">{t('shared')}</p>}
      {app.status === 'tracked' ? (
        <>
          <dl className="gap-x-space-7 gap-y-space-4 flex flex-wrap">
            {figure(
              t('last30'),
              app.last30Days
                ? format.number(app.last30Days.transactions)
                : t('notListed'),
            )}
            {app.last30Days &&
              figure(t('rank'), t('rankValue', { rank: app.last30Days.rank }))}
            {figure(
              t('last365'),
              app.last365Days
                ? format.number(app.last365Days.transactions)
                : t('notListed'),
            )}
          </dl>
          <Trend app={app} name={name} />
        </>
      ) : (
        <p className="type-body-small">
          {t(app.status === 'not_read' ? 'notRead' : 'notTracked')}
        </p>
      )}
      {app.awards.length > 0 && (
        <div className="gap-space-2 flex flex-col">
          <p className="type-label">{t('awards')}</p>
          <WorkAwards awards={app.awards} here={name} workOf={workOf} />
        </div>
      )}
    </li>
  );
}

export function CardanoUse({
  work,
  name,
  workOf,
}: {
  work: EntityBodyOfWork;
  name: string;
  workOf: (award: WorkAward) => AwardWork[];
}) {
  const t = useTranslations('entityBodyOfWork.use');
  return (
    <WorkSection name="use" title={t('title')}>
      {work.apps.length ? (
        <>
          <p className="type-body-small text-text-secondary">{t('lead')}</p>
          <ul className="gap-space-4 flex w-full flex-col">
            {work.apps.map((app) => (
              <AppCard key={app.label} app={app} workOf={workOf} />
            ))}
          </ul>
        </>
      ) : (
        <>
          <p className="type-body-small text-text-secondary">
            {t('none', { name })}
          </p>
          <p className="type-body-small text-text-secondary">
            {t.rich('addApp', {
              name,
              add: (text) => (
                <Link href={`${GUIDES}/add-app/`} external>
                  {text}
                </Link>
              ),
              count: (text) => (
                <Link href={`${GUIDES}/tx-rankings/`} external>
                  {text}
                </Link>
              ),
            })}
          </p>
        </>
      )}
    </WorkSection>
  );
}
