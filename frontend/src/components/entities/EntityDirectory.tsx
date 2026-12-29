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
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import {
  entityKinds,
  entityDirectoryPageSize,
  entityDirectorySort,
  defaultEntitySort,
  entitySearchMaxLength,
  entityDirectoryQuery,
  type EntityDirectoryState,
} from '@/lib/entityDirectory';
import { entityDirectoryPath } from '@/lib/entityRoutes';
import type { EntitiesPage, EntityListRow } from '@/lib/entitiesResponse';
import { useTheme } from '@/hooks/useTheme';
import { EntityCard } from './EntityCard';
import { entityLogoUrl } from '@/lib/entityProfile';
import type { EntityCardFigure } from './entity.types';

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
  data,
  loading,
  failed,
  onChange,
  retry,
  dropped = [],
}: {
  state: EntityDirectoryState;
  data?: EntitiesPage;
  loading: boolean;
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
  const active = Boolean(state.q || state.kind || state.profile || state.sort);
  const reset = () =>
    onChange({
      q: '',
      kind: undefined,
      profile: undefined,
      sort: undefined,
      page: 1,
    });
  const unavailable = failed && !data;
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
        <p
          role="status"
          aria-label={t('resultCount')}
          aria-live="polite"
          aria-atomic="true"
          className={loading || unavailable ? 'sr-only' : 'type-body-strong'}
        >
          {!loading &&
            !unavailable &&
            data &&
            (active
              ? t('filteredCount', {
                  count: data.totalItems,
                  total: data.totalEntities,
                })
              : t('count', { count: data.totalItems }))}
        </p>
        {dropped.length > 0 && (
          <Alert kind="info" title={t('correctedTitle')}>
            {t('corrected', { keys: dropped.join(', ') })}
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
        {!unavailable && loading && (
          <LoadingPlaceholder label={t('loading')}>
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
          </LoadingPlaceholder>
        )}
        {!unavailable && !loading && data && (
          <>
            {active && (
              <div>
                <Button variant="text" onClick={reset}>
                  {t('reset')}
                </Button>
              </div>
            )}
            {(data.stale || failed) && (
              <Alert kind="warning" title={t('staleTitle')}>
                {t('staleBody', { date: read })}
              </Alert>
            )}
            {data.totalEntities === 0 && (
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
            {data.totalEntities > 0 && data.totalItems === 0 && (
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
            {data.totalItems > 0 && (
              <div className={grid} data-entity-grid data-content-reveal>
                {data.data.map((row) => (
                  <EntityCard
                    key={row.slug}
                    entity={{
                      slug: row.slug,
                      name: row.name,
                      kind: row.kind,
                      status:
                        row.status === 'claimed_wallet_linked'
                          ? 'wallet-linked'
                          : row.status,
                      logoUrl:
                        row.logoAllowed && row.logo
                          ? entityLogoUrl(row.logo[logoTheme])
                          : null,
                      // Only the light theme draws a white logo on its dark plate.
                      logoPlate:
                        logoTheme === 'light' ? row.logo?.plate : 'light',
                    }}
                    governanceActions={row.governanceActionsCount}
                    proposals={row.offChainProposalsCount}
                    catalyst={linksCatalyst(row)}
                    missing={row.awardedTotals?.missing}
                    figure={figureFor(row, (reason) => t(`reasons.${reason}`))}
                  />
                ))}
              </div>
            )}
            {data.totalPages > 1 && (
              <Pagination
                page={state.page}
                pageCount={data.totalPages}
                pageSize={entityDirectoryPageSize}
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
