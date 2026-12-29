'use client';

import {
  memo,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { flushSync } from 'react-dom';
import { useFormatter, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { cx, focusRing } from '@/components/ui/classes';
import { Panel, Rows, useDay } from './parts';
import {
  calendarFor,
  useCommits,
  type CommitDay,
  type Period,
} from './projectActivity';

/** The fewest commits in each shade. Fixed, so a busy month never pales the rest. */
const shades = [
  [60, 'bg-action-primary'],
  [20, 'bg-action-primary/75'],
  [5, 'bg-action-primary/50'],
  [1, 'bg-action-primary/25'],
  [0, 'bg-border-subtle/60'],
] as const;
const shadeOf = (count: number) =>
  shades.find(([fewest]) => count >= fewest)![1];

const kindLabels = {
  new: 'newSeries',
  fixed: 'fixedSeries',
  docs: 'docsSeries',
  other: 'otherSeries',
} as const;

function DayCommits({ on, count }: { on: string; count: number }) {
  const t = useTranslations('roadmapPage');
  const { data, isPending, refetch } = useCommits(on, count > 0);
  if (count > 0 && isPending)
    return <p className="text-text-secondary">{t('loadingCommits')}</p>;
  if (count > 0 && !data)
    return (
      <div className="space-y-space-3">
        <p>{t('commitsUnavailable')}</p>
        <Button
          type="button"
          variant="secondary"
          onClick={() => void refetch()}
        >
          {t('retry')}
        </Button>
      </div>
    );
  return (
    // About seven rows show at once. The padding keeps a link's focus ring whole.
    <div className="-ms-space-1 ps-space-1 pe-space-3 max-h-80 overflow-y-auto">
      <Rows
        size={Infinity}
        empty={t('noCommitsDay')}
        rows={(data?.data ?? []).map((commit) => ({
          ...commit,
          end: t(kindLabels[commit.kind]),
        }))}
      />
    </div>
  );
}

/** Memoised, because all time has over a thousand and a choice changes two. */
const DaySquare = memo(function DaySquare({
  on,
  count,
  week,
  weekday,
  name,
  checked,
  onSelect,
}: CommitDay & {
  week: number;
  weekday: number;
  name: string;
  checked: boolean;
  onSelect: (on: string) => void;
}) {
  const t = useTranslations('roadmapPage');
  const label = t('dayCommits', { date: useDay()(on), count });
  return (
    <input
      type="radio"
      name={name}
      value={on}
      checked={checked}
      onChange={() => onSelect(on)}
      aria-label={label}
      title={label}
      style={{ gridArea: `${weekday + 2} / ${week + 2}` }}
      className={cx(
        'rounded-small checked:ring-text-primary ui-hover:ring-border-control not-checked:ui-hover:ring-2 size-5 cursor-pointer appearance-none ring-inset checked:ring-2',
        shadeOf(count),
        focusRing,
      )}
    />
  );
});

function Calendar({
  days,
  selected,
  onSelect,
}: {
  days: readonly CommitDay[];
  selected: string;
  onSelect: (on: string) => void;
}) {
  const t = useTranslations('roadmapPage');
  const format = useFormatter();
  const name = useId();
  const scroller = useRef<HTMLDivElement>(null);
  const { cells, months } = calendarFor(days);

  useEffect(() => {
    const box = scroller.current;
    const cell = box?.querySelector<HTMLElement>(`[value="${selected}"]`);
    if (!box || !cell) return;
    // The weekday names stay in place over the first 40 pixels.
    const hidden =
      cell.offsetLeft < box.scrollLeft + 40 ||
      cell.offsetLeft + cell.offsetWidth > box.scrollLeft + box.clientWidth;
    if (hidden) box.scrollLeft = cell.offsetLeft - box.clientWidth / 2;
  }, [selected]);

  // The browser moves up and down by a day; a column is a week.
  function moveByWeek(event: KeyboardEvent<HTMLDivElement>) {
    const weeks = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    // With another key held it is a shortcut of the browser, such as going back.
    if (!weeks || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const at = days.findIndex(({ on }) => on === selected);
    const next = days[at + weeks * 7];
    if (!next) return;
    scroller.current
      ?.querySelector<HTMLInputElement>(`[value="${next.on}"]`)
      ?.focus();
    onSelect(next.on);
  }

  return (
    <fieldset className="space-y-space-3 min-w-0">
      <legend className="sr-only">{t('pickDay')}</legend>
      <div
        ref={scroller}
        onKeyDown={moveByWeek}
        className="pb-space-2 relative overflow-x-auto"
      >
        <div className="gap-space-1 pe-space-5 grid w-max grid-flow-col grid-rows-[1rem_repeat(7,--spacing(5))]">
          {Array.from({ length: 7 }, (_, weekday) => (
            <span
              key={weekday}
              aria-hidden="true"
              style={{ gridArea: `${weekday + 2} / 1` }}
              className="type-caption bg-surface-raised text-text-secondary -my-space-1 pe-space-2 sticky start-0 z-10 flex items-center"
            >
              {weekday % 2 === 1 &&
                // 4 January 1970 was a Sunday.
                format.dateTime(new Date(Date.UTC(1970, 0, 4 + weekday)), {
                  weekday: 'short',
                  timeZone: 'UTC',
                })}
            </span>
          ))}
          {months.map(({ from, week }) => (
            <span
              key={from}
              aria-hidden="true"
              style={{ gridArea: `1 / ${week + 2}` }}
              className="type-caption text-text-secondary w-0 whitespace-nowrap"
            >
              {format.dateTime(new Date(from), {
                month: 'short',
                ...(from.slice(5, 7) === '01' && { year: 'numeric' }),
                timeZone: 'UTC',
              })}
            </span>
          ))}
          {cells.map((cell) => (
            <DaySquare
              key={cell.on}
              {...cell}
              name={name}
              checked={cell.on === selected}
              onSelect={onSelect}
            />
          ))}
        </div>
      </div>
      <div
        aria-hidden="true"
        className="type-caption text-text-secondary gap-space-1 flex items-center"
      >
        <span>{t('less')}</span>
        {shades.toReversed().map(([fewest, shade]) => (
          <span key={fewest} className={cx('rounded-small size-3.5', shade)} />
        ))}
        <span>{t('more')}</span>
      </div>
    </fieldset>
  );
}

/** Every commit of the period as a calendar, with the chosen day's log. */
export function GitLog({
  days,
  period,
  span,
}: {
  days: readonly CommitDay[];
  period: Period;
  span: string;
}) {
  const t = useTranslations('roadmapPage');
  const day = useDay();
  const active = days.filter(({ count }) => count > 0);
  const [picked, setPicked] = useState<string>();
  const steps = useRef<HTMLDivElement>(null);
  const latest = active.at(-1);
  const chosen = days.find(({ on }) => on === picked) ?? latest;
  const total = active.reduce((sum, { count }) => sum + count, 0);
  if (!latest || !chosen)
    return (
      <Panel title={t('gitLog')} lead={span}>
        <p className="text-text-secondary">{t('noCommits')}</p>
      </Panel>
    );
  const busiest = active.reduce((a, b) => (b.count > a.count ? b : a));
  const earlier = active.findLast(({ on }) => on < chosen.on);
  const later = active.find(({ on }) => on > chosen.on);
  // A button that has just been switched off hands its focus to the other one.
  function step(next?: CommitDay) {
    const pressed = document.activeElement;
    flushSync(() => setPicked(next?.on));
    if (pressed instanceof HTMLButtonElement && pressed.disabled)
      steps.current
        ?.querySelector<HTMLButtonElement>('button:not(:disabled)')
        ?.focus();
  }
  return (
    <Panel
      title={t('gitLog')}
      lead={`${t('commits', { count: total })} · ${span} · ${t('busiest', { date: day(busiest.on), count: busiest.count })}`}
    >
      <div
        className={cx(
          'gap-x-space-6 gap-y-space-5 grid grid-cols-1 items-start',
          period !== 'all' && 'lg:grid-cols-[auto_minmax(0,1fr)]',
        )}
      >
        <Calendar days={days} selected={chosen.on} onSelect={setPicked} />
        <div className="space-y-space-3 min-h-60 min-w-0">
          <div className="gap-space-3 flex flex-wrap items-center justify-between">
            <h3 aria-live="polite" className="type-label">
              {t('dayCommits', { date: day(chosen.on), count: chosen.count })}
            </h3>
            <div ref={steps} className="gap-space-2 flex">
              <Button
                type="button"
                variant="secondary"
                disabled={!earlier}
                onClick={() => step(earlier)}
              >
                {t('earlierDay')}
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={!later}
                onClick={() => step(later)}
              >
                {t('laterDay')}
              </Button>
            </div>
          </div>
          <DayCommits key={chosen.on} on={chosen.on} count={chosen.count} />
        </div>
      </div>
      <p className="type-caption text-text-secondary">{t('gitLogNote')}</p>
    </Panel>
  );
}
