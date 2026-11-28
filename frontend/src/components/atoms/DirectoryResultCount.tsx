'use client';
import { useTranslations } from 'next-intl';
import type { DirectoryState } from '@/lib/directory';

export function DirectoryResultCount({
  state,
  totalItems,
  unavailable = false,
}: {
  state: DirectoryState;
  totalItems?: number;
  unavailable?: boolean;
}) {
  const t = useTranslations('directory');
  const activeFilters = [
    state.onChainStatus,
    state.campaignStatus,
    state.includeRetired && 'includeRetired',
    state.type,
  ].filter((value): value is string => !!value);
  const filtered = activeFilters.length > 0;
  const hasCount = !unavailable && typeof totalItems === 'number';
  let label = '';
  if (unavailable) label = t('unavailable');
  else if (hasCount) {
    let countKey = 'count';
    if (state.query) countKey = 'countSearch';
    else if (filtered) countKey = 'countFiltered';
    label = t(countKey, { count: totalItems, query: state.query });
  }
  const filters = activeFilters
    .map((value) => t(`filterValues.${value}`))
    .join(', ');
  return (
    <p
      id="directory-result-count"
      aria-live="polite"
      aria-atomic="true"
      tabIndex={-1}
      className="type-body-strong mb-space-4"
    >
      <span>{label}</span>
      {hasCount && (
        <span className="sr-only">
          {' '}
          {t('viewContext', {
            page: state.page,
            sort: t(`sortValues.${state.sort}`),
            order: t(`orderValues.${state.order}`),
            filters: filters || t('noFilters'),
          })}
        </span>
      )}
    </p>
  );
}
