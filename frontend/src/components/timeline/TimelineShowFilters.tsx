'use client';
import { useId } from 'react';
import { useTranslations } from 'next-intl';
import { ToggleFilterChip } from '@/components/ui/FilterChip';
import { TIMELINE_CATEGORIES, type TimelineCategory } from '@/lib/timeline';
const labels = {
  va: 'votes',
  d: 'delegations',
  n: 'notes',
  p: 'polls',
  b: 'budgetBallots',
} as const;
export function TimelineShowFilters({
  selected,
  onToggle,
  votesOnly = false,
  description,
}: {
  selected: readonly TimelineCategory[];
  onToggle: (chip: TimelineCategory) => void;
  votesOnly?: boolean;
  description?: string;
}) {
  const t = useTranslations('timeline');
  const id = useId();
  return (
    <div>
      <fieldset className="mb-space-4 gap-space-2 flex flex-wrap items-center">
        <legend className="type-label me-space-3 py-space-2 float-start">
          {t('show')}
        </legend>
        {TIMELINE_CATEGORIES.map((chip) => (
          <ToggleFilterChip
            key={chip}
            data-filter-focus={`category-${chip}`}
            label={t(labels[chip])}
            pressed={selected.includes(chip)}
            aria-disabled={(votesOnly && chip !== 'va') || undefined}
            aria-describedby={votesOnly && chip !== 'va' ? id : undefined}
            onPressedChange={() => {
              if (!votesOnly || chip === 'va') onToggle(chip);
            }}
          />
        ))}
      </fieldset>
      {votesOnly ? (
        <p id={id} className="type-body-small text-text-secondary mb-space-4">
          {description}
        </p>
      ) : null}
    </div>
  );
}
