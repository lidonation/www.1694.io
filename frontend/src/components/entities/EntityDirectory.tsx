'use client';

import { linksCatalyst } from '@/lib/catalystProposals';
import { useState } from 'react';
import { useFormatter, useTranslations, useLocale } from 'next-intl';
import { headerDestinations } from '@/components/layout/header.types';
import { DirectoryFrame } from '@/components/directory/DirectoryFrame';
import { SearchField } from '@/components/ui/SearchField';
import { SelectButton } from '@/components/ui/SelectButton';
import { Pagination } from '@/components/ui/Pagination';
import { StatePanel } from '@/components/ui/StatePanel';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { raisedPanel } from '@/components/ui/classes';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import {
  entityKinds,
  entityDirectoryPageSize,
  entityDirectorySort,
  entityOrder,
  entityPageSize,
  entitySortDirection,
  entitySortDirections,
  entityTableSorts,
  defaultEntitySort,
  entitySearchMaxLength,
  entityDirectoryQuery,
  networkPreset,
  type EntityDirectoryState,
  type EntitySort,
  type EntitySortDirection,
} from '@/lib/entityDirectory';
import { entityDirectoryPath } from '@/lib/entityRoutes';
import type { EntitiesPage, EntityListRow } from '@/lib/entitiesResponse';
import { useScreenDimension } from '@/hooks/useScreenDimension';
import { useTheme } from '@/hooks/useTheme';
import { useSourceName } from './bodyOfWork/useSourceName';
import { EntityCard } from './EntityCard';
import { EntityTable } from './EntityTable';
import { entityReference } from './entityReference';
import { useEntityDate } from './useEntityDate';
import type { EntityCardFigure } from './entity.types';
import type { LoadedNetwork } from './network/loadNetwork';

const grid =
  'gap-space-5 grid min-w-0 grid-cols-1 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4';
function figureFor(
  row: EntityListRow,
  reason: (key: string) => string,
): EntityCardFigure {
  const { awarded: figure, awardedTotals, paidInUsdm } = row;
  if (awardedTotals?.totals.length)
    return { kind: 'totals', totals: awardedTotals.totals };
  // A request that was never enacted awards a true zero, which is no ada amount either.
  const hasAda = figure.kind === 'amount' || figure.kind === 'on group page';
  if (!hasAda && paidInUsdm?.kind === 'amount')
    return { kind: 'usdm', amount: paidInUsdm.amount };
  switch (figure.kind) {
    case 'amount':
    case 'zero':
      return { kind: 'awarded', lovelace: figure.amount };
    case 'on group page':
      return { kind: 'group' };
    case 'not attributable':
      return { kind: 'not-attributable', reason: reason(figure.reason) };
    default:
      return { kind: 'not-published' };
  }
}

/** The funding sources whose awards the rows leave out. */
function unreadSources(rows: EntityListRow[]) {
  const unread = new Set(rows.flatMap((row) => row.unavailableSources ?? []));
  if (rows.some((row) => row.awardedTotals?.missing?.includes('catalyst')))
    unread.add('project-catalyst');
  return [...unread];
}

function TableSkeleton() {
  return (
    <div className="border-border-subtle rounded-medium bg-surface-raised border">
      {Array.from({ length: 10 }, (_, i) => (
        <div
          key={i}
          className="gap-space-4 px-space-3 border-border-subtle flex h-12 items-center border-t first:border-t-0"
        >
          <Skeleton className="size-8 shrink-0" />
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-4 w-1/6" />
          <Skeleton className="hidden h-4 w-1/6 md:block" />
          <Skeleton className="hidden h-4 w-1/6 md:block" />
        </div>
      ))}
    </div>
  );
}

function EntitySearch({
  query,
  onChange,
}: {
  query: string;
  onChange: (q: string) => void;
}) {
  const t = useTranslations('entityDirectory');
  const [value, setValue] = useState({ observed: query, draft: query });
  if (value.observed !== query)
    setValue({
      observed: query,
      draft: value.draft.trim() === query ? value.draft : query,
    });
  const change = (q: string) => {
    setValue({ observed: query, draft: q });
    onChange(q);
  };
  return (
    <SearchField
      label={t('search')}
      labelVisible
      clearLabel={t('clearName')}
      placeholder={t('searchPlaceholder')}
      value={value.draft}
      maxLength={entitySearchMaxLength}
      onValueChange={change}
      onClear={() => change('')}
    />
  );
}

export function EntityDirectory({
  state,
  data: page,
  network,
  loading,
  reordering = false,
  failed,
  onChange,
  retry,
  dropped = [],
}: {
  state: EntityDirectoryState;
  data?: EntitiesPage;
  /** Only in the network view, which has its own request and loads its own code. */
  network?: LoadedNetwork;
  loading: boolean;
  /** The table still shows its rows in the order before the last sort. */
  reordering?: boolean;
  failed: boolean;
  onChange: (changes: Partial<EntityDirectoryState>) => void;
  retry: () => void;
  dropped?: string[];
}) {
  const t = useTranslations('entityDirectory');
  const parts = useTranslations('entityParts');
  const format = useFormatter();
  const locale = useLocale();
  const { resolvedTheme } = useTheme();
  const logoTheme = resolvedTheme === 'dark' ? 'dark' : 'light';
  const sourceName = useSourceName();
  const formatDate = useEntityDate();
  const table = state.view === 'table';
  const isNetwork = state.view === 'network';
  const data = isNetwork ? undefined : page;
  const { isMobile } = useScreenDimension();
  const shown = isNetwork
    ? network?.filterNetwork(
        network.view,
        state,
        sourceName,
        (state.show ?? networkPreset(isMobile)) === 'list',
      )
    : undefined;
  const ignored = [...dropped];
  if (
    isNetwork &&
    state.node &&
    network?.view.nodes.every(({ id }) => id !== state.node)
  )
    ignored.push('node');
  // In the network, a currency changes sizes and leaves every entity in.
  const active = Boolean(
    state.q ||
    state.kind ||
    state.profile ||
    (isNetwork
      ? state.source ||
        state.link ||
        state.people ||
        state.until ||
        state.undated
      : state.sort || state.dir || state.currency),
  );
  const reset = () =>
    onChange({
      q: '',
      kind: undefined,
      profile: undefined,
      sort: undefined,
      dir: undefined,
      currency: isNetwork ? state.currency : undefined,
      source: undefined,
      link: undefined,
      people: undefined,
      until: undefined,
      undated: undefined,
      page: 1,
    });
  const unavailable = failed && !data && !shown;
  const noEntities = data?.totalEntities === 0 || shown?.count.of === 0;
  const noMatch = data ? data.totalItems === 0 : Boolean(shown?.empty);
  const unread = table && data ? unreadSources(data.data) : [];
  const sort = entityDirectorySort(state);
  const read = data?.readAt
    ? format.dateTime(new Date(data.readAt), {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      })
    : t('unknownDate');
  const toolbar = unavailable ? null : (
    <div className="gap-space-4 flex min-w-0 flex-wrap items-end">
      <div className="min-w-0 grow basis-64">
        <EntitySearch query={state.q} onChange={(q) => onChange({ q })} />
      </div>
      <SelectButton
        label={t('kind')}
        value={state.kind ?? 'all'}
        options={[
          { value: 'all', label: t('allKinds') },
          ...entityKinds.map((value) => ({
            value,
            label: parts(`kinds.${value}`),
          })),
        ]}
        onValueChange={(kind) =>
          onChange({
            kind:
              kind === 'all'
                ? undefined
                : (kind as EntityDirectoryState['kind']),
          })
        }
      />
      <SelectButton
        label={t('profile')}
        value={state.profile ?? 'all'}
        options={[
          { value: 'all', label: t('allProfiles') },
          { value: 'claimed', label: parts('status.claimed') },
          { value: 'unclaimed', label: parts('status.unclaimed') },
        ]}
        onValueChange={(profile) =>
          onChange({
            profile:
              profile === 'all'
                ? undefined
                : (profile as EntityDirectoryState['profile']),
          })
        }
      />
      {isNetwork ? null : table ? (
        // From 768 px the column headers sort.
        <div className="md:hidden">
          <SelectButton
            label={t('sort')}
            value={`${sort} ${entitySortDirection(state)}`}
            options={entityTableSorts.flatMap((key) =>
              entitySortDirections.map((dir) => ({
                value: `${key} ${dir}`,
                label: t(`table.orders.${key}.${dir}`, {
                  currency: state.currency ?? 'ADA',
                }),
              })),
            )}
            onValueChange={(value) => {
              const [key, dir] = value.split(' ');
              onChange(
                entityOrder(key as EntitySort, dir as EntitySortDirection),
              );
            }}
          />
        </div>
      ) : (
        <SelectButton
          label={t('sort')}
          value={entityDirectorySort(state)}
          options={[
            { value: 'awarded', label: t('awardedSort') },
            { value: 'name', label: t('nameSort') },
            { value: 'proposals', label: t('proposalsSort') },
          ]}
          onValueChange={(sort) =>
            onChange({
              sort:
                sort === defaultEntitySort
                  ? undefined
                  : (sort as EntityDirectoryState['sort']),
            })
          }
        />
      )}
      {isNetwork && network && (
        <network.NetworkFilters
          view={network.view}
          state={state}
          onChange={onChange}
        />
      )}
    </div>
  );
  return (
    <DirectoryFrame
      content={{
        title: t('title'),
        lead: t('lead'),
        home: t('home'),
        filters: t('filters'),
        results: t('results'),
        toolbar,
      }}
    >
      <div className="gap-space-5 flex min-w-0 flex-col" aria-busy={loading}>
        <div className="gap-space-3 flex min-w-0 flex-col items-start sm:flex-row sm:items-center sm:justify-between">
          <p
            role="status"
            aria-label={t('resultCount')}
            aria-live="polite"
            aria-atomic="true"
            className={unavailable ? 'sr-only' : 'type-body-strong min-h-6'}
          >
            {reordering && t('loading')}
            {!loading &&
              shown &&
              (active
                ? t('network.showing', {
                    count: shown.count.nodes,
                    total: shown.count.of,
                  })
                : t('network.summary', shown.count))}
            {!loading &&
              !reordering &&
              !unavailable &&
              data &&
              (active
                ? t('filteredCount', {
                    count: data.totalItems,
                    total: data.totalEntities,
                  })
                : t('count', { count: data.totalItems }))}
          </p>
          {(!unavailable || isNetwork) && (
            <SegmentedControl
              label={t('view.label')}
              options={[
                { value: 'cards', label: t('view.cards') },
                { value: 'table', label: t('view.table') },
                { value: 'network', label: t('view.network') },
              ]}
              value={state.view ?? 'cards'}
              onValueChange={(view) =>
                onChange({ view: view === 'cards' ? undefined : view })
              }
            />
          )}
        </div>
        {ignored.length > 0 && (
          <Alert kind="info" title={t('correctedTitle')}>
            {t('corrected', { keys: ignored.join(', ') })}
          </Alert>
        )}
        {unavailable && (
          <div role="alert">
            <StatePanel
              headingLevel={2}
              title={t('errorTitle')}
              actions={[{ children: t('retry'), onClick: retry }]}
            >
              {t('errorBody')}
            </StatePanel>
          </div>
        )}
        {!unavailable && loading && isNetwork && (
          <LoadingPlaceholder label={t('network.loading')}>
            <div
              className={`${raisedPanel} type-body text-text-secondary flex h-80 items-center justify-center`}
            >
              {t('network.loading')}
            </div>
          </LoadingPlaceholder>
        )}
        {!unavailable && loading && !isNetwork && (
          <LoadingPlaceholder label={t('loading')}>
            {table ? (
              <TableSkeleton />
            ) : (
              <div className={grid}>
                {Array.from({ length: entityDirectoryPageSize }, (_, i) => (
                  <div
                    key={i}
                    className="gap-space-4 p-space-5 border-border-subtle rounded-medium flex flex-col border"
                  >
                    <Skeleton className="h-12 w-12" />
                    <Skeleton className="h-6 w-3/4" />
                    <Skeleton className="h-4 w-1/2" />
                    <Skeleton className="h-16" />
                  </div>
                ))}
              </div>
            )}
          </LoadingPlaceholder>
        )}
        {!unavailable && !loading && (data || shown) && (
          <>
            {active && (
              <div>
                <Button variant="text" onClick={reset}>
                  {t('reset')}
                </Button>
              </div>
            )}
            {(data?.stale || failed) && (
              <Alert kind="warning" title={t('staleTitle')}>
                {t('staleBody', { date: read })}
              </Alert>
            )}
            {noEntities && (
              <StatePanel
                headingLevel={2}
                title={t('emptyTitle')}
                actions={[
                  {
                    children: t('browseActions'),
                    href: headerDestinations.onChain,
                  },
                ]}
              >
                {t('emptyBody')}
              </StatePanel>
            )}
            {!noEntities && noMatch && (
              <StatePanel
                headingLevel={2}
                title={t('noMatchTitle')}
                actions={[{ children: t('clear'), onClick: reset }]}
              >
                {state.q
                  ? t('noMatchQuery', { query: state.q })
                  : t('noMatchFilters')}
              </StatePanel>
            )}
            {unread.length > 0 && (
              <Alert
                kind="warning"
                title={t('table.unreadTitle', {
                  sources: format.list(unread.map(sourceName)),
                })}
              >
                {t('table.unreadBody', { count: unread.length })}
              </Alert>
            )}
            {table && data?.catalystReadAt && (
              <p className="type-body-small text-text-secondary">
                {t('table.catalystRead', {
                  date: formatDate(data.catalystReadAt),
                })}
              </p>
            )}
            {table &&
              state.currency &&
              (sort === 'awarded' || sort === 'paid') && (
                <p className="type-body-small text-text-secondary">
                  {t('table.sortedIn', { currency: state.currency })}
                </p>
              )}
            {data && !noMatch && table && (
              <div data-entity-table aria-busy={reordering}>
                <EntityTable
                  rows={data.data}
                  state={state}
                  theme={logoTheme}
                  onChange={onChange}
                />
              </div>
            )}
            {network && shown && !noMatch && (
              <network.EntityNetwork
                view={network.view}
                shown={shown}
                state={state}
                onChange={onChange}
              />
            )}
            {data && !noMatch && !table && (
              <div className={grid} data-entity-grid data-content-reveal>
                {data.data.map((row) => (
                  <EntityCard
                    key={row.slug}
                    entity={entityReference(row, logoTheme)}
                    governanceActions={row.governanceActionsCount}
                    proposals={row.offChainProposalsCount}
                    catalyst={linksCatalyst(row)}
                    missing={row.awardedTotals?.missing}
                    figure={figureFor(row, (reason) => t(`reasons.${reason}`))}
                  />
                ))}
              </div>
            )}
            {data && data.totalPages > 1 && (
              <Pagination
                page={state.page}
                pageCount={data.totalPages}
                pageSize={entityPageSize(state)}
                compactOnMobile
                onPageChange={(page) => onChange({ page })}
                getHref={(page) =>
                  `/${locale}${entityDirectoryPath}?${entityDirectoryQuery({ ...state, page })}`
                }
              />
            )}
          </>
        )}
      </div>
    </DirectoryFrame>
  );
}
