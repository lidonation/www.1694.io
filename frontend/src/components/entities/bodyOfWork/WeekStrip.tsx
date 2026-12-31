import { memo } from 'react';
import { weeksInYear, type WeekReading } from '@/lib/entityBodyOfWork';

const step = 10;
const cell = 8;
const levels = [0.35, 0.55, 0.78, 1];

/** Apart from the marker, so that moving the slider does not draw a year of cells again in every row. */
const Weeks = memo(function Weeks({
  weeks,
  highest,
}: {
  weeks: readonly (WeekReading | null)[];
  highest: number;
}) {
  return weeks.map(
    (week, index) =>
      week && (
        <g key={index}>
          <rect
            x={index * step + 1}
            y={2}
            width={cell}
            height={18}
            rx={1.5}
            fill={week.commits ? 'var(--data-1)' : 'var(--border-subtle)'}
            opacity={
              week.commits
                ? // The square root keeps one busy week from fading out all others.
                  levels[
                    Math.ceil(
                      Math.sqrt(week.commits / highest) * levels.length,
                    ) - 1
                  ]
                : undefined
            }
          />
          {week.versions > 0 && (
            <circle cx={index * step + 5} cy={27} r={3} fill="var(--data-2)" />
          )}
        </g>
      ),
  );
});

/** A year of weeks: the darker the cell, the more commits; a dot under it is a version. The row says the same in words. */
export function WeekStrip({
  weeks,
  highest,
  selected,
}: {
  weeks: readonly (WeekReading | null)[];
  highest: number;
  selected: number;
}) {
  return (
    <svg
      aria-hidden="true"
      data-work-weeks
      viewBox={`0 0 ${weeksInYear * step} 32`}
      className="block h-auto w-full max-w-130"
    >
      <Weeks weeks={weeks} highest={highest} />
      <rect
        x={selected * step}
        y={1}
        width={step}
        height={20}
        rx={2}
        fill="none"
        stroke="var(--text-primary)"
        strokeWidth={1.5}
      />
    </svg>
  );
}
