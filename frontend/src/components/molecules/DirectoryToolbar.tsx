'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { useDebouncedCallback } from 'use-debounce';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { FilterChip } from '@/components/ui/FilterChip';
import { SearchField } from '@/components/ui/SearchField';
import { SelectButton } from '@/components/ui/SelectButton';
import { useDirectoryUrl } from '@/hooks/useDirectoryUrl';
import {
  appliedDirectoryFilters,
  directoryDiscoveryReset,
  directoryFilterParams,
  directoryFilterState,
  directoryFilters,
  directorySortOptions,
} from '@/lib/directory';
import {
  DirectoryFilterSheet,
  type DirectoryChoiceGroup,
} from './DirectoryFilterSheet';

const ANY = 'any';

export default function DirectoryToolbar() {
  const t = useTranslations('directory.toolbar');
  const { state, write } = useDirectoryUrl();
  const applied = appliedDirectoryFilters(state);

  // `sent` is the query this field last wrote, so its own URL change coming
  // back does not overwrite what was typed since.
  const [draft, setDraft] = useState(state.query);
  const [sent, setSent] = useState(state.query);
  const [seen, setSeen] = useState(state.query);
  if (seen !== state.query) {
    setSeen(state.query);
    if (state.query !== sent) {
      setDraft(state.query);
      setSent(state.query);
    }
  }
  const search = useDebouncedCallback((term: string) => {
    setSent(term);
    write({ s: term });
  }, 300);
  useEffect(() => {
    // A shared URL must not be overwritten by a timer from the previous query.
    search.cancel();
  }, [state.query, search]);
  const emptySearch = () => {
    search.cancel();
    setDraft('');
    setSent('');
  };

  const groups = directoryFilters.flatMap((filter) =>
    filter.key === 'includeRetired'
      ? []
      : [
          {
            key: filter.key,
            param: filter.param,
            label: t(`groups.${filter.key}`),
            options: [
              { value: ANY, label: t('any') },
              ...filter.values.map((value) => ({
                value,
                label: t(`options.${value}`),
              })),
            ],
          },
        ],
  ) satisfies DirectoryChoiceGroup[];

  const clearFilters =
    applied.length > 0 || state.query ? (
      <Button
        variant="text"
        onClick={() => {
          emptySearch();
          write(directoryDiscoveryReset());
        }}
      >
        {t('clearFilters')}
      </Button>
    ) : null;

  return (
    <div className="gap-space-3 flex flex-wrap items-center">
      <div className="min-w-0 basis-full lg:flex-1 lg:basis-0">
        <SearchField
          label={t('searchLabel')}
          placeholder={t('searchPlaceholder')}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            search(event.target.value);
          }}
          onClear={() => {
            emptySearch();
            write({ s: undefined });
          }}
          data-test-id="drep-search-input"
        />
      </div>
      {/* `contents` lets the button sit beside the sort and the chips wrap under both. */}
      <div data-directory-filters="compact" className="contents lg:hidden">
        <DirectoryFilterSheet
          query={state.query}
          filters={directoryFilterState(state)}
          groups={groups}
          any={ANY}
          onApply={(next) => write(directoryFilterParams(next))}
        />
        {clearFilters ? (
          <div className="gap-space-2 order-1 flex basis-full flex-wrap items-center">
            {applied.length > 0 ? (
              <ul
                aria-label={t('applied')}
                className="gap-space-2 flex flex-wrap items-center"
              >
                {applied.map(({ key, param, value }) => (
                  <li key={key} className="flex">
                    <FilterChip
                      label={
                        key === 'includeRetired'
                          ? t('includeRetired')
                          : t('chip', {
                              label: t(`groups.${key}`),
                              value: t(`options.${value}`),
                            })
                      }
                      onRemove={() => write({ [param]: undefined })}
                    />
                  </li>
                ))}
              </ul>
            ) : null}
            {clearFilters}
          </div>
        ) : null}
      </div>
      <SelectButton
        label={t('sortLabel')}
        options={directorySortOptions.map((value) => ({
          value,
          label: t(`sortOptions.${value}`),
        }))}
        value={`${state.sort}-${state.order}`}
        onValueChange={(value) => {
          const [sort, order] = value.split('-');
          write({ sort, order });
        }}
      />
      <div
        data-directory-filters="row"
        className="gap-space-3 order-1 hidden basis-full flex-wrap items-center lg:flex"
      >
        {groups.map(({ key, param, label, options }) => (
          <SelectButton
            key={key}
            label={label}
            options={options}
            showLabel
            value={state[key] ?? ANY}
            onValueChange={(value) =>
              write({ [param]: value === ANY ? undefined : value })
            }
          />
        ))}
        <Checkbox
          label={t('includeRetired')}
          checked={Boolean(state.includeRetired)}
          onCheckedChange={(checked) =>
            write({ include_retired: checked ? 'true' : undefined })
          }
        />
        {clearFilters}
      </div>
    </div>
  );
}
