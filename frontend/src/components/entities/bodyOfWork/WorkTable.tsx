'use client';

import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import {
  Slider,
  SliderControl,
  SliderThumb,
  SliderTrack,
} from '@ui-sdk/react/slider';
import { Button } from '@/components/ui/Button';
import { cx, focusRing } from '@/components/ui/classes';
import { Link } from '@/components/ui/Link';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import {
  orderRows,
  ownWeeks,
  repositoryWeeks,
  tableFirstWeek,
  weeksInYear,
  weekStart,
  workKinds,
  workOrders,
  type AwardSource,
  type AwardWork,
  type EntityBodyOfWork,
  type WorkAward,
  type WorkKind,
  type WorkOrder,
  type WorkRepository,
  type WorkRow,
} from '@/lib/entityBodyOfWork';
import { useEntityDate } from '../useEntityDate';
import { RepositoryReach } from './RepositoryReach';
import { useSourceName } from './useSourceName';
import { WeekStrip } from './WeekStrip';
import { WorkAwards } from './WorkAwards';
import { WorkSection } from './WorkSection';

const previewRows = 15;
const phoneRows = 5;
const useWorkTranslations = () => useTranslations('entityBodyOfWork');

// Every row is drawn again for each step of the slider, so what no week changes is memoized.
const Work = memo(function Work({
  repository,
  awards,
}: Pick<WorkRow, 'repository' | 'awards'>) {
  const t = useWorkTranslations();
  const date = useEntityDate();
  if (!repository)
    return (
      <span className="type-body-small">
        {t('table.noWork')}
        {awards[0].award?.title && (
          <span className="sr-only" translate="no" lang="und">
            {`: ${awards[0].award.title}`}
          </span>
        )}
      </span>
    );
  const { name, url, description, language, shared, missingSince } = repository;
  return (
    <span className="gap-space-1 flex min-w-0 flex-col items-start font-normal">
      <Link href={url} external>
        <span translate="no" className="min-w-0 wrap-anywhere">
          {name}
        </span>
      </Link>
      {description && (
        <span
          className="type-body-small line-clamp-3"
          title={description}
          translate="no"
          lang="und"
        >
          {description}
        </span>
      )}
      {language && (
        <span className="type-caption text-text-secondary" translate="no">
          {language}
        </span>
      )}
      {shared && <span className="type-caption">{t('table.shared')}</span>}
      {missingSince && (
        <span className="type-caption">
          {t('table.missing', { date: date(missingSince) })}
        </span>
      )}
    </span>
  );
});

function Activity({
  repository,
  firstWeek,
  week,
  highest,
}: {
  repository?: WorkRepository;
  firstWeek?: string;
  week: number;
  highest: number;
}) {
  const t = useWorkTranslations();
  const weeks = useMemo(
    () => repository && firstWeek && repositoryWeeks(repository, firstWeek),
    [repository, firstWeek],
  );
  if (!repository)
    return (
      <span className="type-body-small text-text-secondary">
        {t('table.noActivity')}
      </span>
    );
  if (!repository.activity || !weeks)
    return <span className="type-body-small">{t('table.notRead')}</span>;
  const { weeklyCommits, weeklyVersions, commits } = repository.activity;
  const reading = weeks[week];
  const versions = weeklyVersions.reduce((sum, n) => sum + n, 0);
  return (
    <div className="gap-space-1 flex min-w-0 flex-col">
      <WeekStrip weeks={weeks} highest={highest} selected={week} />
      <span className="type-body-small">
        {commits
          ? t('table.activeWeeks', {
              count: weeklyCommits.filter(Boolean).length,
              weeks: weeksInYear,
            })
          : t('table.noCommits')}
        {versions > 0 && ` · ${t('table.versions', { count: versions })}`}
      </span>
      {(commits > 0 || versions > 0) && (
        <span className="type-caption text-text-secondary" data-work-week>
          {reading
            ? t('table.chosenWeek', reading)
            : t('table.chosenWeekNotRead')}
        </span>
      )}
      <RepositoryReach repository={repository} />
    </div>
  );
}

const Commits = memo(function Commits({
  repository,
}: {
  repository?: WorkRepository;
}) {
  const t = useWorkTranslations();
  const format = useFormatter();
  const date = useEntityDate();
  const activity = repository?.activity;
  if (!activity) return <span aria-hidden="true">—</span>;
  return (
    <span className="gap-space-1 flex flex-wrap items-baseline min-[900px]:flex-col min-[900px]:items-end">
      <span className="type-body-strong tabular-nums">
        {format.number(activity.commits)}
      </span>
      <span className="type-caption min-[900px]:sr-only">
        {t('table.commitsUnit', { count: activity.commits })}
      </span>
      {activity.lastCommitAt && (
        <span className="type-caption text-text-secondary">
          {t('table.lastCommit', { date: date(activity.lastCommitAt) })}
        </span>
      )}
    </span>
  );
});

function WeekSlider({
  work,
  firstWeek,
  week,
  onWeek,
}: {
  work: EntityBodyOfWork;
  firstWeek: string;
  week: number;
  onWeek: (week: number) => void;
}) {
  const t = useWorkTranslations();
  const date = useEntityDate();
  const totals = useMemo(
    () => ownWeeks(work.repositories, firstWeek),
    [work.repositories, firstWeek],
  );
  const reading = (at: number) => {
    const day = date(weekStart(firstWeek, at));
    const total = totals[at];
    return total
      ? t('week.reading', { date: day, ...total })
      : t('week.notRead', { date: day });
  };
  return (
    <div className="gap-space-1 flex w-full max-w-2xl min-w-0 flex-col">
      <span aria-hidden="true" className="type-label">
        {t('week.label')}
      </span>
      <Slider
        className="px-space-3 w-full"
        min={0}
        max={weeksInYear - 1}
        largeStep={4}
        value={week}
        onValueChange={onWeek}
        format={reading}
      >
        <SliderControl className="flex h-11 touch-none items-center">
          <SliderTrack className="bg-border-control rounded-pill relative h-1 w-full">
            <SliderThumb
              aria-label={t('week.label')}
              className="bg-action-primary border-surface-raised has-focus-visible:outline-focus-ring rounded-pill absolute top-1/2 size-5 border-2 shadow has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
            />
          </SliderTrack>
        </SliderControl>
      </Slider>
      <p className="type-body-small" data-work-reading>
        {reading(week)}
      </p>
      <p className="type-caption text-text-secondary">{t('week.note')}</p>
    </div>
  );
}

// A row is one table row from 900 px and a stacked block below it, in the same
// markup. Changing `display` drops a table's meaning in some browsers, so each
// part names its role.
const wide = {
  table: 'block w-full min-[900px]:table min-[900px]:table-fixed',
  head: 'sr-only min-[900px]:not-sr-only min-[900px]:table-header-group',
  body: 'gap-space-3 flex flex-col min-[900px]:table-row-group',
  row: 'border-border-subtle rounded-medium bg-surface-raised p-space-4 gap-space-4 flex flex-col border min-[900px]:table-row min-[900px]:rounded-none min-[900px]:border-x-0 min-[900px]:bg-transparent',
  cell: 'block min-w-0 text-start align-top min-[900px]:table-cell min-[900px]:px-space-3 min-[900px]:py-space-4',
};

export function WorkTable({
  rows,
  source,
  work,
  workOf,
}: {
  /** Already narrowed to the chosen source, so the filters count what they show. */
  rows: readonly WorkRow[];
  source?: AwardSource;
  work: EntityBodyOfWork;
  workOf: (award: WorkAward) => AwardWork[];
}) {
  const t = useWorkTranslations();
  const format = useFormatter();
  const sourceName = useSourceName();
  const [chosenKind, setKind] = useState<WorkKind | 'all'>('all');
  const [order, setOrder] = useState<WorkOrder>('funded');
  const [week, setWeek] = useState(weeksInYear - 1);
  const [expanded, setExpanded] = useState(false);
  const revealed = useRef<number>(null);
  const body = useRef<HTMLTableSectionElement>(null);
  // The button leaves the page once used, so focus goes to the first row it revealed.
  useLayoutEffect(() => {
    if (!expanded || revealed.current === null) return;
    body.current
      ?.querySelector<HTMLElement>(`[data-row="${revealed.current}"]`)
      ?.focus();
    revealed.current = null;
  }, [expanded]);
  const firstWeek = useMemo(
    () => tableFirstWeek(work.repositories),
    [work.repositories],
  );
  const highest = useMemo(
    () =>
      Math.max(
        1,
        ...work.repositories.flatMap(
          ({ activity }) => activity?.weeklyCommits ?? [],
        ),
      ),
    [work.repositories],
  );
  const counts = {
    linked: 0,
    unlinked: 0,
    unfunded: 0,
  };
  for (const { kind } of rows) counts[kind]++;
  // Another source can have no row of the chosen kind.
  const kind = chosenKind !== 'all' && counts[chosenKind] ? chosenKind : 'all';
  const matching = useMemo(
    () =>
      orderRows(
        kind === 'all' ? rows : rows.filter((row) => row.kind === kind),
        order,
      ),
    [rows, kind, order],
  );
  const visible = expanded ? matching : matching.slice(0, previewRows);
  const showAll = () => {
    revealed.current = window.matchMedia('(width >= 48rem)').matches
      ? previewRows
      : phoneRows;
    setExpanded(true);
  };
  // The API leaves out a funding group's awards, so its code must not read as unfunded.
  const onGroupPage = work.groups.length > 0;
  const hasRows = work.repositories.length + work.awardsWithoutWork.length > 0;
  const columns = [
    [t('table.work'), 'w-[26%]'],
    [t('table.funding'), 'w-[34%]'],
    [t('table.activity'), 'w-[28%]'],
    [t('table.commits'), 'w-[12%] min-[900px]:text-end'],
  ] as const;
  return (
    <WorkSection name="work" title={t('table.title')}>
      <div className="type-body-small text-text-secondary gap-space-2 flex max-w-3xl flex-col">
        <p>{t('table.lead')}</p>
        {work.repositories.length > 0 && <p>{t('reach.lead')}</p>}
        {work.commits && (
          <p>
            {t('table.total', {
              commits: format.number(work.commits.total),
              count: work.commits.repositories,
            })}
          </p>
        )}
      </div>
      {hasRows ? (
        <>
          <div className="gap-space-4 flex flex-wrap">
            {!onGroupPage && (
              <SegmentedControl
                label={t('filter.label')}
                value={kind}
                onValueChange={setKind}
                options={[
                  {
                    value: 'all',
                    label: t('filter.all', { count: rows.length }),
                  },
                  ...workKinds
                    .filter((value) => counts[value])
                    .map((value) => ({
                      value,
                      label: t(`filter.${value}`, { count: counts[value] }),
                    })),
                ]}
              />
            )}
            <SegmentedControl
              label={t('order.label')}
              value={order}
              onValueChange={setOrder}
              options={workOrders.map((value) => ({
                value,
                label: t(`order.${value}`),
              }))}
            />
          </div>
          {firstWeek && (
            <WeekSlider
              work={work}
              firstWeek={firstWeek}
              week={week}
              onWeek={setWeek}
            />
          )}
          <p role="status" className="type-body-small text-text-secondary">
            {source
              ? t('table.countFrom', {
                  count: matching.length,
                  source: sourceName(source),
                })
              : t('table.count', { count: matching.length })}
          </p>
          {matching.length > 0 ? (
            <table role="table" className={wide.table}>
              <caption className="sr-only">{t('table.title')}</caption>
              <thead role="rowgroup" className={wide.head}>
                <tr role="row">
                  {columns.map(([label, className]) => (
                    <th
                      key={label}
                      role="columnheader"
                      scope="col"
                      className={cx(
                        'type-label text-text-secondary px-space-3 py-space-2 text-start',
                        className,
                      )}
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody role="rowgroup" ref={body} className={wide.body}>
                {visible.map((row, index) => (
                  <tr
                    key={row.key}
                    role="row"
                    tabIndex={-1}
                    data-row={index}
                    data-work-row={row.kind}
                    className={cx(
                      wide.row,
                      focusRing,
                      !expanded && index >= phoneRows && 'max-md:hidden',
                    )}
                  >
                    <th role="rowheader" scope="row" className={wide.cell}>
                      <Work repository={row.repository} awards={row.awards} />
                    </th>
                    <td role="cell" className={wide.cell}>
                      {onGroupPage ? (
                        <span className="type-body-small text-text-secondary">
                          {t('award.onGroupPage')}
                        </span>
                      ) : (
                        <WorkAwards
                          awards={row.awards}
                          here={row.repository?.name}
                          source={source}
                          workOf={workOf}
                        />
                      )}
                    </td>
                    <td role="cell" className={wide.cell}>
                      <Activity
                        repository={row.repository}
                        firstWeek={firstWeek}
                        week={week}
                        highest={highest}
                      />
                    </td>
                    <td
                      role="cell"
                      className={cx(
                        wide.cell,
                        !row.repository?.activity &&
                          'hidden min-[900px]:table-cell',
                        'min-[900px]:text-end',
                      )}
                    >
                      <Commits repository={row.repository} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="type-body-small">{t('table.noneFromSource')}</p>
          )}
          {!expanded && matching.length > phoneRows && (
            <span className={matching.length > previewRows ? '' : 'md:hidden'}>
              <Button variant="secondary" onClick={showAll}>
                {t('table.showAll', { count: matching.length })}
              </Button>
            </span>
          )}
        </>
      ) : (
        <p className="type-body-small">{t('table.nothing')}</p>
      )}
    </WorkSection>
  );
}
