'use client';

import { useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { useFormatter, useTranslations } from 'next-intl';
import { ReportButton } from '@/components/reports/ReportProvider';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { SearchField } from '@/components/ui/SearchField';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { StatePanel } from '@/components/ui/StatePanel';
import { cx, raisedPanel } from '@/components/ui/classes';
import { useSmoothHeight } from '@/hooks/useSmoothHeight';
import { ActivityChart } from './ActivityChart';
import {
  buckets,
  figuresFor,
  periods,
  useActivityPage,
  type ActivityPage,
  type Period,
  type Work,
} from './projectActivity';

const pageSize = 10;
const statuses = ['all', 'progress', 'review', 'planned'] as const;
const statusKinds = {
  progress: 'warning',
  review: 'info',
  planned: 'neutral',
} as const;

function useDay() {
  const format = useFormatter();
  return (on: string) =>
    format.dateTime(new Date(on), { dateStyle: 'medium', timeZone: 'UTC' });
}

function Panel({
  title,
  lead,
  children,
}: {
  title: string;
  lead?: ReactNode;
  children: ReactNode;
}) {
  const { box, content } = useSmoothHeight<HTMLElement, HTMLDivElement>();
  return (
    <section ref={box} className={raisedPanel}>
      <div ref={content} className="space-y-4">
        <div>
          <h2 className="type-title-md">{title}</h2>
          {lead && (
            <p className="type-body-small text-text-secondary mt-1">{lead}</p>
          )}
        </div>
        {children}
      </div>
    </section>
  );
}

/** Project titles are written in English in every language. */
function ProjectLink({ url, title }: { url: string; title: string }) {
  return (
    <Link href={url} external>
      <span lang="en">{title}</span>
    </Link>
  );
}

type Row = { url: string; title: string; end: ReactNode };
function Rows({ rows, empty }: { rows: readonly Row[]; empty?: string }) {
  const t = useTranslations('roadmapPage');
  const [shown, setShown] = useState(pageSize);
  const list = useRef<HTMLUListElement>(null);
  // The button goes away on the last page, so focus moves to the first new row.
  function showMore() {
    flushSync(() => setShown((count) => count + pageSize));
    list.current?.children[shown]?.querySelector('a')?.focus();
  }
  if (!rows.length) return <p className="text-text-secondary">{empty}</p>;
  return (
    <>
      <ul ref={list}>
        {rows.slice(0, shown).map(({ url, title, end }, index) => (
          <li
            key={`${url}-${index}`}
            className="border-border-subtle flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t py-2.5 [overflow-wrap:anywhere]"
          >
            <span className="min-w-0 flex-1 basis-56">
              <ProjectLink url={url} title={title} />
            </span>
            <span className="type-caption text-text-secondary">{end}</span>
          </li>
        ))}
      </ul>
      {rows.length > shown && (
        <Button type="button" variant="secondary" onClick={showMore}>
          {t('showMore')}
        </Button>
      )}
    </>
  );
}

function OpenWork({ work }: { work: readonly Work[] }) {
  const t = useTranslations('roadmapPage');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<(typeof statuses)[number]>('all');
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = work.filter(
    (item) =>
      (status === 'all' || item.status === status) &&
      words.every((word) => item.title.toLowerCase().includes(word)),
  );
  return (
    <Panel title={t('working')} lead={t('openNow', { count: work.length })}>
      <SearchField
        label={t('search')}
        placeholder={t('search')}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onClear={() => setQuery('')}
      />
      <SegmentedControl
        label={t('status')}
        value={status}
        onValueChange={setStatus}
        options={statuses.map((value) => ({ value, label: t(value) }))}
      />
      <p role="status" className="type-body-small text-text-secondary">
        {t('found', { count: found.length })}
      </p>
      <Rows
        key={`${status} ${query}`}
        empty={t('noWork')}
        rows={found.map((item) => ({
          ...item,
          end: <Badge kind={statusKinds[item.status]}>{t(item.status)}</Badge>,
        }))}
      />
    </Panel>
  );
}

function Figures({ data, today }: { data: ActivityPage; today: string }) {
  const t = useTranslations('roadmapPage');
  const format = useFormatter();
  const day = useDay();
  const [period, setPeriod] = useState<Period>('90');
  const [kind, setKind] = useState<'new' | 'fixed'>('new');
  const figures = figuresFor(data, today, period);
  const span =
    period === 'all' ? t('allTime') : t('lastDays', { count: Number(period) });
  const cards = [
    ['newFigure', figures.new.length, span],
    ['fixes', figures.fixed.length, span],
    [
      'closed',
      figures.closed,
      figures.medianDays === null
        ? span
        : t('median', { days: figures.medianDays }),
    ],
    ['releases', figures.releases.length, span],
  ] as const;
  const chart = (series: readonly (readonly string[])[]) =>
    buckets(series, today, period);
  const dates = (changes: ActivityPage['changes']) =>
    changes.map(({ on }) => on);
  return (
    <div className="space-y-4">
      <SegmentedControl
        label={t('period')}
        value={period}
        onValueChange={setPeriod}
        options={periods.map((value) => ({
          value,
          label:
            value === 'all'
              ? t('allTime')
              : t('days', { count: Number(value) }),
        }))}
      />
      <dl aria-live="polite" className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {cards.map(([key, count, note]) => (
          <div key={key} className={raisedPanel}>
            <dt className="type-body-small text-text-secondary">{t(key)}</dt>
            <dd>
              <span className="type-title-xl block">
                {format.number(count)}
              </span>
              <span className="type-body-small text-text-secondary">
                {note}
              </span>
            </dd>
          </div>
        ))}
      </dl>
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-4">
          <Panel title={t('whatsNew')} lead={span}>
            <SegmentedControl
              label={t('changeKind')}
              value={kind}
              onValueChange={setKind}
              options={(['new', 'fixed'] as const).map((value) => ({
                value,
                label: t(value, { count: figures[value].length }),
              }))}
            />
            <Rows
              key={`${kind} ${period}`}
              empty={t('noChanges')}
              rows={figures[kind].map((item) => ({
                ...item,
                end: day(item.on),
              }))}
            />
          </Panel>
          <Panel title={t('pace')} lead={`${t('paceLead')} · ${span}`}>
            <ActivityChart
              title={t('pace')}
              series={[t('newSeries'), t('fixedSeries')]}
              data={chart([dates(figures.new), dates(figures.fixed)])}
              monthly={period === 'all'}
            />
          </Panel>
          <Panel title={t('milestones')}>
            {data.milestones.length ? (
              <ul className="space-y-4">
                {data.milestones.map(({ title, url, open, closed }) => {
                  const total = open + closed;
                  const progress = t('milestoneProgress', {
                    closed: format.number(closed),
                    total: format.number(total),
                  });
                  return (
                    <li key={url} className="space-y-1.5">
                      <div className="flex flex-wrap justify-between gap-x-4">
                        <ProjectLink url={url} title={title} />
                        <span className="type-body-small text-text-secondary">
                          {progress}
                        </span>
                      </div>
                      <div
                        aria-hidden="true"
                        className="bg-surface-sunken h-2 overflow-hidden rounded-full"
                      >
                        <div
                          className="bg-data-1 h-full rounded-full"
                          style={{
                            width: `${total ? (closed / total) * 100 : 0}%`,
                          }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-text-secondary">{t('noMilestones')}</p>
            )}
          </Panel>
        </div>
        <div className="min-w-0 space-y-4">
          <OpenWork work={data.work} />
          <Panel title={t('flow')} lead={`${t('flowLead')} · ${span}`}>
            <ActivityChart
              title={t('flow')}
              series={[t('openedSeries'), t('closedSeries')]}
              data={chart([
                data.issues.map(({ openedOn }) => openedOn),
                data.issues.flatMap(({ closedOn }) => closedOn ?? []),
              ])}
              monthly={period === 'all'}
            />
          </Panel>
          <Panel
            title={t('checks')}
            lead={
              figures.checks.length
                ? t('checksPassed', {
                    passed: format.number(figures.checksPassed),
                    total: format.number(figures.checks.length),
                  })
                : undefined
            }
          >
            {figures.checks.length ? (
              <ul>
                {figures.checks.slice(0, 5).map(({ url, on, passed }) => (
                  <li
                    key={url}
                    className="border-border-subtle flex flex-wrap justify-between gap-2 border-t py-2.5"
                  >
                    <Link href={url} external>
                      {day(on)}
                    </Link>
                    <Badge kind={passed ? 'success' : 'danger'}>
                      {t(passed ? 'passed' : 'failed')}
                    </Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-text-secondary">{t('noChecks')}</p>
            )}
          </Panel>
          {data.releases.length > 0 && (
            <Panel title={t('latestReleases')}>
              <Rows
                rows={data.releases.slice(0, 5).map(({ name, url, on }) => ({
                  title: name,
                  url,
                  end: day(on),
                }))}
              />
            </Panel>
          )}
        </div>
      </div>
      <div className="type-body-small text-text-secondary">
        <p>{t('updated', { date: day(today) })}</p>
        <p>{t('note')}</p>
      </div>
    </div>
  );
}

export function RoadmapPage() {
  const t = useTranslations('roadmapPage');
  const day = useDay();
  const { data, isPending, refetch } = useActivityPage();
  const latest = data?.data.releases[0];
  return (
    <div className="space-y-8 py-10">
      <div className="flex flex-wrap items-center justify-between gap-6">
        <div className="space-y-3">
          <h1 className="type-title-xl">{t('title')}</h1>
          <p className="type-body-large text-text-secondary">{t('lead')}</p>
          {latest && (
            <p className="flex flex-wrap items-center gap-2">
              <Badge kind="info">{t('latestRelease')}</Badge>
              <span>
                {t.rich('releasedOn', {
                  name: latest.name,
                  date: day(latest.on),
                  link: (chunks) => (
                    <Link inline href={latest.url} external>
                      {chunks}
                    </Link>
                  ),
                })}
              </span>
            </p>
          )}
        </div>
        <ReportButton />
      </div>
      {data && (
        <Figures data={data.data} today={data.refreshedAt.slice(0, 10)} />
      )}
      {isPending && <p role="status">{t('loading')}</p>}
      {!data && !isPending && (
        <StatePanel
          title={t('unavailableTitle')}
          headingLevel={2}
          actions={[
            {
              type: 'button',
              children: t('retry'),
              onClick: () => void refetch(),
            },
          ]}
        >
          {t('unavailable')}
        </StatePanel>
      )}
    </div>
  );
}
