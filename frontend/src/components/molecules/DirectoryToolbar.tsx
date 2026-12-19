'use client';

import { useDirectoryMatch } from '@/components/directory/DirectoryMatchProvider';

import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { useDebouncedCallback } from 'use-debounce';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { FilterChip } from '@/components/ui/FilterChip';
import { SearchField } from '@/components/ui/SearchField';
import { SelectButton } from '@/components/ui/SelectButton';
import { useDirectoryUrl } from '@/hooks/useDirectoryUrl';
import { adaHandlesEnabled } from '@/lib/adaHandleSwitch';
import { isExplicitHandleQuery } from '@/lib/handleSearch';
import {
  appliedDirectoryFilters,
  directoryDiscoveryReset,
  directoryFilterParams,
  directoryFilterState,
  directoryFilters,
  directorySortChoices,
  hasDirectorySearch,
} from '@/lib/directory';
import {
  DirectoryFilterSheet,
  type DirectoryChoiceGroup,
} from './DirectoryFilterSheet';

const ANY = 'any';

export default function DirectoryToolbar() {
  const t = useTranslations('directory.toolbar');
  const list = useTranslations('directory.list');
  const match = useDirectoryMatch();
  const allowMatch = match?.canSort ?? false;
  const { state, write, externalSearch, isPending } =
    useDirectoryUrl(allowMatch);
  // Without a search the API serves one order and no campaign filter.
  const searched = hasDirectorySearch(state.query);
  const handles = adaHandlesEnabled();
  const searchLabel = t(handles ? 'searchLabel' : 'searchLabelPlain');
  const sortOptions = directorySortChoices(state.query, allowMatch);
  const applied = appliedDirectoryFilters(state);
  const searchForm = useRef<HTMLFormElement>(null);
  const composing = useRef(false);

  const [draft, setDraft] = useState(externalSearch.query);
  const [draftSource, setDraftSource] = useState(externalSearch.revision);
  if (draftSource !== externalSearch.revision) {
    setDraftSource(externalSearch.revision);
    setDraft(externalSearch.query);
  }

  const applySearch = (term: string) => {
    const query = term.trim();
    if (query !== state.query) write({ s: query });
  };
  // Explicit `$handle` input skips the debounce: it resolves once on Enter
  // or blur, so per-keystroke lookups never fire while the reader is typing.
  const search = useDebouncedCallback(
    (term: string) => {
      if (!isExplicitHandleQuery(term)) applySearch(term);
    },
    300,
    { trailing: true },
  );
  useEffect(() => {
    // A shared URL must not be overwritten by a timer from the previous query.
    search.cancel();
  }, [externalSearch.revision, search]);
  const emptySearch = () => {
    search.cancel();
    setDraft('');
  };

  const groups = directoryFilters.flatMap((filter) =>
    filter.key === 'includeRetired' ||
    (filter.key === 'campaignStatus' && !searched)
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

  const canClear = Boolean(applied.length || state.query || draft);
  // Keep the reset button's footprint, even when there is nothing to reset.
  const clearFilters = (
    <div style={{ visibility: canClear ? undefined : 'hidden' }}>
      <Button
        variant="text"
        onClick={() => {
          emptySearch();
          write(directoryDiscoveryReset());
          searchForm.current
            ?.querySelector('input')
            ?.focus({ preventScroll: true });
        }}
      >
        {t('clearFilters')}
      </Button>
    </div>
  );

  return (
    <div className="gap-space-3 flex flex-wrap items-center">
      <form
        ref={searchForm}
        role="search"
        method="get"
        aria-label={searchLabel}
        className="relative min-w-0 basis-full lg:flex-1 lg:basis-0"
        onSubmit={(event) => {
          event.preventDefault();
          if (composing.current) return;
          search.cancel();
          applySearch(draft);
        }}
      >
        <SearchField
          label={searchLabel}
          placeholder={t(
            handles ? 'searchPlaceholder' : 'searchPlaceholderPlain',
          )}
          name="s"
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          value={draft}
          onChange={(event) => {
            const value = event.currentTarget.value;
            setDraft(value);
            if (!composing.current) search(value);
          }}
          onBlur={(event) => {
            // Explicit `$handle` input resolves once on blur as well as on
            // Enter, including when passive display is hidden. Ordinary text
            // keeps the debounced write; cancelling first drops a pending one.
            if (composing.current) return;
            if (!event.currentTarget.contains(event.relatedTarget)) {
              search.cancel();
              applySearch(draft);
            }
          }}
          onCompositionStart={() => {
            composing.current = true;
            search.cancel();
          }}
          onCompositionEnd={(event) => {
            composing.current = false;
            search(event.currentTarget.value);
          }}
          onClear={() => {
            emptySearch();
            applySearch('');
          }}
          data-test-id="drep-search-input"
        />
        {isPending && (
          <div
            role="progressbar"
            aria-label={list('loading')}
            className="bg-action-primary pointer-events-none absolute inset-x-4 -bottom-1 h-0.5 rounded-full motion-safe:animate-pulse"
          />
        )}
      </form>
      {/* `contents` lets the button sit beside the sort and the chips wrap under both. */}
      <div data-directory-filters="compact" className="contents lg:hidden">
        <DirectoryFilterSheet
          query={state.query}
          filters={directoryFilterState(state)}
          groups={groups}
          any={ANY}
          onApply={(next) => write(directoryFilterParams(next))}
        />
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
      </div>
      <SelectButton
        label={t('sortLabel')}
        options={sortOptions.map((value) => ({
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
