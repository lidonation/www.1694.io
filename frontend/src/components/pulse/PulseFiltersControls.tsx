'use client';
import { useEffect, useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@ui-sdk/react/button';
import {
  Select,
  SelectLabel,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@ui-sdk/react/select';
import {
  Combobox,
  ComboboxLabel,
  ComboboxInput,
  ComboboxContent,
  ComboboxList,
  ComboboxItem,
} from '@ui-sdk/react/combobox';
import {
  Collapsible,
  CollapsibleTrigger,
  CollapsiblePanel,
} from '@ui-sdk/react/collapsible';
import { TimelineShowFilters } from '@/components/timeline/TimelineShowFilters';
import { FilterChip } from '@/components/ui/FilterChip';
import { cx, inputBase, focusRing } from '@/components/ui/classes';
import { timelineCategories, toggleTimelineCategory } from '@/lib/timeline';
import { pulseCategoryUrl } from '@/lib/pulseFilterAddress';
import { searchPulseSelections } from '@/services/requests/pulseSelections';
import { searchPulseHandle } from '@/services/requests/pulseHandleSelection';
import { isExplicitHandleQuery } from '@/lib/handleSearch';
import { adaHandlesEnabled } from '@/lib/adaHandleSwitch';
import { GOVERNANCE_ACTION_TYPES } from '../../../../backend/src/common/drep-votes.types';
import type { PulseFilters } from './types';
import type { PulseSelection } from './filter.types';
const field = cx(inputBase, 'rounded-medium min-h-11 px-space-3');
const popup =
  'bg-surface-raised border-border-control text-text-primary rounded-medium max-h-80 max-w-[calc(100vw-2rem)] overflow-auto border p-space-1 shadow-lg [width:var(--anchor-width)]';
const item =
  'type-body-small rounded-small cursor-pointer px-space-3 py-space-2 data-highlighted:bg-surface-sunken ui-focus:outline-focus-ring';
export function PulseFiltersControls({
  filters,
  selections,
  onChange,
  announce,
  expanded,
  onExpandedChange,
}: {
  filters: PulseFilters;
  selections: PulseSelection[];
  onChange: (
    filters: PulseFilters,
    selections: PulseSelection[],
    focusFirst?: boolean,
  ) => void;
  announce: (text: string) => void;
  expanded: boolean;
  onExpandedChange: (value: boolean) => void;
}) {
  const t = useTranslations('pulse');
  const id = useId();
  const [wide, setWide] = useState(true);
  useEffect(() => {
    const media = window.matchMedia('(min-width: 768px)');
    const update = () => setWide(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<PulseSelection[]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [searched, setSearched] = useState(false);
  const updateQuery = (value: string) => {
    setQuery(value);
    setSearched(false);
    setMatches([]);
    setStatus(value.trim() ? 'loading' : 'idle');
  };
  useEffect(() => {
    if (!query.trim()) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      (isExplicitHandleQuery(query)
        ? searchPulseHandle(query, controller.signal)
        : searchPulseSelections(query, controller.signal)
      )
        .then((result) => {
          if (controller.signal.aborted) return;
          setMatches(result);
          setStatus('idle');
          setSearched(true);
          if (!result.length) announce(t('noSelectionMatches'));
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setStatus('error');
            announce(t('searchError'));
          }
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, announce, t]);
  const votesOnly = !!(filters.type || filters.action);
  const selected = timelineCategories(
    votesOnly ? 'va' : (filters.category ?? null),
  );
  const count =
    Number(!!filters.type) + Number(!!filters.drep) + Number(!!filters.action);
  const hasFilters = Object.keys(filters).length > 0;
  const remove = (key: keyof PulseFilters) => {
    const next = { ...filters };
    delete next[key];
    if ((key === 'type' || key === 'action') && !next.type && !next.action)
      delete next.category;
    onChange(
      next,
      selections.filter((x) => x.kind !== key),
      true,
    );
  };
  const typeItems = [
    { value: 'all', label: t('allTypes') },
    ...GOVERNANCE_ACTION_TYPES.map((value) => ({
      value,
      label: t(`actionTypes.${value}`),
    })),
  ];
  return (
    <search
      aria-label={t('filterLabel')}
      className="mb-space-6 min-w-0"
      data-pulse-filters
    >
      <TimelineShowFilters
        selected={selected}
        votesOnly={votesOnly}
        description={t('votesOnly')}
        onToggle={(chip) => {
          if (selected.length === 1 && selected.includes(chip)) {
            announce(t('lastKind'));
            return;
          }
          const url = pulseCategoryUrl(
            new URL(window.location.href),
            toggleTimelineCategory(selected, chip),
          );
          const next = { ...filters };
          const category = url.searchParams.get('category');
          if (category) next.category = category;
          else delete next.category;
          onChange(next, selections);
        }}
      />
      <Collapsible open={wide || expanded} onOpenChange={onExpandedChange}>
        <CollapsibleTrigger
          className={cx(
            'type-label text-action-primary mb-space-3 min-h-11 cursor-pointer underline md:hidden',
            focusRing,
          )}
          data-filter-focus="more"
        >
          {t('moreFilters')}
          {count ? ` (${t('filtersOn', { count })})` : ''}
        </CollapsibleTrigger>
        <CollapsiblePanel
          className="pulse-filter-panel"
          data-mobile-open={expanded}
        >
          <div className="gap-space-4 grid min-w-0 md:max-w-[46rem] md:grid-cols-2">
            <Select
              items={typeItems}
              value={filters.type ?? 'all'}
              onValueChange={(value) => {
                if (!value) return;
                const next = { ...filters };
                if (value === 'all') {
                  delete next.type;
                  if (!next.action) delete next.category;
                } else {
                  next.type = String(value);
                  next.category = 'va';
                }
                onChange(next, selections);
              }}
            >
              <div className="gap-space-2 flex min-w-0 flex-col">
                <SelectLabel className="type-label">
                  {t('actionType')}
                </SelectLabel>
                <SelectTrigger
                  className={cx(field, 'flex items-center justify-between')}
                  data-filter-focus="type"
                >
                  <SelectValue />
                  <span aria-hidden="true">⌄</span>
                </SelectTrigger>
              </div>
              <SelectContent className={popup} data-filter-focus="type">
                {typeItems.map((option) => (
                  <SelectItem
                    key={option.value}
                    value={option.value}
                    className={item}
                  >
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="min-w-0">
              <Combobox
                items={matches.map((x) => ({
                  value: `${x.kind}:${x.id}`,
                  label: x.label,
                }))}
                filter={false}
                status={status}
                query={query}
                onQueryChange={updateQuery}
                value={null}
                onValueChange={(value) => {
                  const match = matches.find(
                    (x) => `${x.kind}:${x.id}` === value,
                  );
                  if (!match) return;
                  const next = { ...filters };
                  delete next.drep;
                  delete next.action;
                  next[match.kind] = match.id;
                  if (next.type || next.action) next.category = 'va';
                  else if (filters.action) delete next.category;
                  onChange(next, [match]);
                  updateQuery('');
                }}
              >
                <div className="gap-space-2 flex flex-col">
                  <ComboboxLabel className="type-label">
                    {t('oneIdentity')}
                  </ComboboxLabel>
                  <ComboboxInput
                    className={field}
                    aria-describedby={id}
                    maxLength={128}
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    data-filter-focus="identity"
                  />
                  <p id={id} className="type-caption text-text-secondary">
                    {t(
                      adaHandlesEnabled() ? 'searchHelpHandles' : 'searchHelp',
                    )}
                  </p>
                </div>
                <ComboboxContent className={popup}>
                  <ComboboxList>
                    {matches.map((match) => (
                      <ComboboxItem
                        key={`${match.kind}:${match.id}`}
                        value={`${match.kind}:${match.id}`}
                        label={match.label}
                        className={item}
                      >
                        <span className="block break-words">{match.label}</span>
                        <span className="type-caption text-text-secondary block truncate">
                          {t(
                            match.kind === 'drep' ? 'drepLabel' : 'actionLabel',
                          )}{' '}
                          · {match.id}
                        </span>
                      </ComboboxItem>
                    ))}
                  </ComboboxList>
                </ComboboxContent>
              </Combobox>
              {searched && !matches.length ? (
                <p className="type-body-small mt-space-2">
                  {t('noSelectionMatches')}
                </p>
              ) : null}
              {status === 'error' ? (
                <p className="type-body-small text-status-warning mt-space-2">
                  {t('searchError')}
                </p>
              ) : null}
            </div>
          </div>
        </CollapsiblePanel>
      </Collapsible>
      {hasFilters ? (
        <div className="mt-space-4 gap-space-2 flex min-w-0 flex-wrap items-center">
          {filters.type ? (
            <FilterChip
              label={t(`actionTypes.${filters.type}`)}
              onRemove={() => remove('type')}
            />
          ) : null}
          {selections.map((selection) => (
            <span key={selection.kind} className="pulse-selection">
              <FilterChip
                label={selection.label}
                onRemove={() => remove(selection.kind)}
              />
            </span>
          ))}
          <Button
            className={cx(
              'type-body-small min-h-11 cursor-pointer underline',
              focusRing,
            )}
            onClick={() => {
              updateQuery('');
              onChange({}, [], true);
            }}
            data-filter-focus="clear"
          >
            {t('clearFilters')}
          </Button>
        </div>
      ) : null}
    </search>
  );
}
