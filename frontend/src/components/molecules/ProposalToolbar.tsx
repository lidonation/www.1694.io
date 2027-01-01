'use client';
import { useEffect, useRef, useState } from 'react';
import { useProposalTranslations } from '@/hooks/useProposalTranslations';
import { useProposalFilters } from '@/hooks/useProposalFilters';
import { isPaymentRecord } from '@/lib/proposalScope';
import { useDebouncedCallback } from 'use-debounce';
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '@ui-sdk/react/popover';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { SearchField } from '@/components/ui/SearchField';
import { SelectButton } from '@/components/ui/SelectButton';
import { FilterChip } from '@/components/ui/FilterChip';
import { FilterSheet } from './FilterSheet';
import {
  filterValues,
  proposalSorts,
  type FundingToolbarGroup,
  type ProposalFilter,
} from '@/lib/proposalToolbar';

type Props = {
  group?: FundingToolbarGroup;
  query: Record<string, string>;
  write: (changes: Record<string, string | undefined>) => void;
  externalSearch: { query: string };
};
type Choices = Pick<Props, 'query' | 'write'> & { filters: ProposalFilter[] };

function FilterFields({ filters, query, write }: Choices) {
  return (
    <div className="gap-space-4 flex min-w-0 flex-col">
      {filters.map((filter) => (
        <fieldset key={filter.key} className="min-w-0">
          <legend className="type-label text-text-primary mb-space-2">
            {filter.label}
          </legend>
          <div className="flex flex-col [&_[data-slot=label]]:h-9 [&_[data-slot=label]]:min-h-9 [&_[data-slot=label]]:w-full">
            {filter.values.map((option) => (
              <Checkbox
                key={option.value}
                label={option.label}
                checked={filterValues(query, filter.key).includes(option.value)}
                onCheckedChange={(checked) => {
                  const values = new Set(filterValues(query, filter.key));
                  if (filter.key === 'onchain') values.clear();
                  if (checked) values.add(option.value);
                  else values.delete(option.value);
                  write({ [filter.key]: [...values].join(',') || undefined });
                }}
              />
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

export function ProposalFilterRail({ group, query, write }: Props) {
  const t = useProposalTranslations();
  const filters = useProposalFilters(group);
  return (
    <aside
      aria-label={t('filters')}
      data-proposal-filters="rail"
      className="border-border-subtle rounded-large bg-surface-raised p-space-4 wide:sticky wide:top-4 wide:block hidden max-h-[calc(100dvh-2rem)] w-76 shrink-0 self-start overflow-y-auto border"
    >
      <h2 className="type-title-sm mb-space-4">{t('filters')}</h2>
      <FilterFields filters={filters} query={query} write={write} />
    </aside>
  );
}

export function ProposalToolbar({
  group,
  query,
  write,
  externalSearch,
}: Props) {
  const t = useProposalTranslations();
  const filters = useProposalFilters(group);
  const paymentRecord = isPaymentRecord(group?.mechanism.kind);
  const sorts = proposalSorts(group);
  const sortLabel = (sort: string) => {
    if (paymentRecord && sort === 'updatedAt') return t('sorts.paidOn');
    if (paymentRecord && sort === 'budget') return t('sorts.paidAmount');
    return t(`sorts.${sort}` as 'sorts.updatedAt');
  };
  const searchLabel = t(paymentRecord ? 'searchWithdrawals' : 'search');
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(query);
  const [draft, setDraft] = useState(externalSearch.query);
  const [source, setSource] = useState(externalSearch);
  if (source !== externalSearch) {
    setSource(externalSearch);
    setDraft(externalSearch.query);
  }
  const composing = useRef(false);
  const applySearch = (value: string) => {
    if (value !== (query.search ?? '')) write({ search: value || undefined });
  };
  const search = useDebouncedCallback(applySearch, 300);
  useEffect(() => {
    search.cancel();
  }, [externalSearch, search]);
  const applied = filters.flatMap((filter) =>
    filter.values
      .filter((option) =>
        filterValues(query, filter.key).includes(option.value),
      )
      .map((option) => ({ ...option, key: filter.key, filter: filter.label })),
  );
  const staged = Object.fromEntries(
    filters.map((f) => [f.key, pending[f.key] || undefined]),
  );
  return (
    <div
      data-slot="proposal-toolbar"
      className="gap-space-3 flex min-w-0 flex-wrap items-center [&_button:not([role=checkbox])]:min-h-11 [&_button:not([role=checkbox])]:min-w-11 [&_input]:min-h-11"
    >
      <form
        role="search"
        aria-label={searchLabel}
        className="shell:flex-1 shell:basis-0 min-w-0 basis-full"
        onSubmit={(event) => {
          event.preventDefault();
          if (!composing.current) {
            search.cancel();
            applySearch(draft);
          }
        }}
      >
        <SearchField
          label={searchLabel}
          placeholder={t(
            paymentRecord
              ? 'searchWithdrawalsPlaceholder'
              : 'searchPlaceholder',
          )}
          name="search"
          maxLength={1000}
          value={draft}
          onChange={(event) => {
            setDraft(event.currentTarget.value);
            if (!composing.current) search(event.currentTarget.value);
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
            search.cancel();
            setDraft('');
            applySearch('');
          }}
        />
      </form>
      <div data-proposal-filters="sheet" className="shell:hidden">
        <FilterSheet
          title={t('filters')}
          triggerLabel={t('filterCount', { count: applied.length })}
          applyLabel={t('apply')}
          open={open}
          onOpenChange={(next) => {
            if (next) setPending(query);
            setOpen(next);
          }}
          onApply={() => {
            setOpen(false);
            write(staged);
          }}
        >
          <FilterFields
            filters={filters}
            query={pending}
            write={(changes) =>
              setPending({
                ...pending,
                ...Object.fromEntries(
                  Object.entries(changes).map(([k, v]) => [k, v ?? '']),
                ),
              })
            }
          />
        </FilterSheet>
      </div>
      <SelectButton
        label={t('sort')}
        showLabel
        options={sorts.flatMap((sort) =>
          ['desc', 'asc'].map((order) => ({
            value: `${sort}-${order}`,
            label: sortLabel(sort) + ' · ' + t(order as 'asc' | 'desc'),
          })),
        )}
        value={`${sorts.includes(query.sort) ? query.sort : 'updatedAt'}-${query.order ?? 'desc'}`}
        onValueChange={(value) => {
          const [sort, order] = value.split('-');
          write({ sort, order });
        }}
      />
      <div
        data-proposal-filters="row"
        className="gap-space-3 shell:flex wide:hidden order-1 hidden basis-full flex-wrap"
      >
        {filters.map((filter) => (
          <Popover key={filter.key}>
            <PopoverTrigger
              render={<Button variant="secondary">{filter.label}</Button>}
            />
            <PopoverContent
              align="start"
              sideOffset={4}
              className="rounded-medium border-border-control bg-surface-raised text-text-primary p-space-4 max-h-80 max-w-[calc(100vw-32px)] min-w-55 overflow-y-auto border"
            >
              <PopoverTitle className="sr-only">{filter.label}</PopoverTitle>
              <FilterFields filters={[filter]} query={query} write={write} />
            </PopoverContent>
          </Popover>
        ))}
      </div>
      {applied.length > 0 && (
        <ul
          aria-label={t('applied')}
          className="gap-space-2 order-2 flex basis-full flex-wrap"
        >
          {applied.map((option) => (
            <li key={`${option.key}/${option.value}`}>
              <FilterChip
                label={`${option.filter}: ${option.label}`}
                onRemove={() =>
                  write({
                    [option.key]:
                      filterValues(query, option.key)
                        .filter((v) => v !== option.value)
                        .join(',') || undefined,
                  })
                }
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
