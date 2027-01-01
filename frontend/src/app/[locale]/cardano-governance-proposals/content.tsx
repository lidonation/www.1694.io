'use client';
import { ProposalGridSkeleton } from '@/components/ui/ShapedLoader';
import { CycleFiguresRegion } from '@/components/budget/CycleFigures';
import type { CycleFiguresSeed } from '@/services/cycleFigures.schema';
import { useProposalFilters } from '@/hooks/useProposalFilters';
import { useProposalUrl } from '@/hooks/useProposalUrl';
import { useProposalTranslations } from '@/hooks/useProposalTranslations';
import {
  ProposalToolbar,
  ProposalFilterRail,
} from '@/components/molecules/ProposalToolbar';
import { Pagination } from '@/components/ui/Pagination';
import {
  countsOnchainRecords,
  editProposalQuery,
  filterValues,
} from '@/lib/proposalToolbar';
import { useEffect, useRef, useState } from 'react';
import { StatePanel } from '@/components/ui/StatePanel';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import { DateValue } from '@/components/formatting/Values';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useFrameTranslations } from '@/components/proposals/useFrameTranslations';
import {
  CycleSummaryCards,
  CycleSummaryRegion,
} from '@/components/budget/CycleSummary';
import { MandateActionCard } from '@/components/budget/MandateActionCard';
import { ProposalGroupCard } from '@/components/proposals/ProposalGroupCard';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { proposalListTrail } from '@/lib/pageTrails';
import {
  changeProposalScope,
  correctedProposalAddress,
  dropsSort,
  isPaymentRecord,
  resolveProposalScope,
  supportsPoll,
} from '@/lib/proposalScope';
import {
  proposalFundingGroupsSchema,
  type ProposalFrameSeed,
} from '@/lib/fundingGroups';
import { fundingCycleQuery } from '@/hooks/useFundingCycle';
import { useGetActionsProposalsQuery } from '@/hooks/useGetActionsProposalsQuery';
import { ProposalDownloadButton } from '@/components/molecules/ProposalDownloadButton';
import { useProposalCardTranslations } from '@/components/budget/useProposalCardTranslations';
import { ProposalCardList } from '@/components/budget/ProposalCardList';
import { ConnectedProposalCard } from '@/components/budget/ConnectedProposalCard';
import { Alert } from '@/components/ui/Alert';
import axiosInstance from '@/services/axiosInstance';
import type { CycleSummary } from '@/services/cycleSummary.types';
import type {
  CycleProposalList,
  ProposalCardContext,
} from '@/services/requests/getActionsProposals';

function correctionNotice(
  t: ReturnType<typeof useFrameTranslations>,
  result?: CycleProposalList,
) {
  const notices = [
    result?.corrections.group
      ? t('unknownGroup', {
          value: result.corrections.group,
          group: result.groupName,
        })
      : '',
    result?.corrections.cycle
      ? t('unknownCycle', {
          value: result.corrections.cycle,
          cycle: result.cycleLabel ?? t('noDatedCycle'),
        })
      : '',
    result?.droppedFilters.length
      ? t('droppedFilters', { filters: result.droppedFilters.join(', ') })
      : '',
  ].filter(Boolean);
  return notices.join(' ');
}

function ProposalsPage({
  seed,
  figuresSeed,
}: { seed?: ProposalFrameSeed; figuresSeed?: CycleFiguresSeed } = {}) {
  const t = useFrameTranslations();
  const tt = useProposalTranslations();
  const cardT = useProposalCardTranslations();
  const state = useProposalUrl();
  const params = useSearchParams();
  const router = useRouter();
  const query = state.query;
  const effective = new URLSearchParams(query).toString();
  const address = params.toString();
  const seeded = seed?.query === effective ? seed : undefined;
  // Corrections clear once the address is normalized and refetched, so the
  // notice is held in state: from the server seed, then from browser reads.
  const [notice, setNotice] = useState(() =>
    correctionNotice(t, seeded?.result),
  );
  const {
    actionsProposals: result,
    isActionsProposalsLoading: loading,
    error,
    isFetching,
    isPlaceholderData,
    refetch,
  } = useGetActionsProposalsQuery(
    query,
    (data) => {
      const message = correctionNotice(t, data);
      if (message) setNotice(message);
    },
    seeded?.result,
  );
  const menu = useQuery({
    queryKey: ['funding-groups'],
    queryFn: async () =>
      proposalFundingGroupsSchema.parse(
        (await axiosInstance.get<unknown>('/funding-groups')).data,
      ),
    initialData: seed?.groups,
    staleTime: 60_000,
  });
  const group = menu.data?.find(
    (g) => g.slug === (result?.group ?? query.group),
  );
  // List reads may be pending during a discovery edit. Keep cycle-only data
  // mounted on the URL scope, not on the temporarily absent list result.
  const scopeGroup = result ? result.group : query.group;
  const scopeCycle = result ? result.cycle : query.cycle;
  const { group: summaryGroup, cycle: summaryCycle } = resolveProposalScope(
    menu.data,
    query,
  );
  // The server seed is read for the list API's scope; only reuse it under the
  // same key, so another cycle's metadata is never cached as this one's.
  const seededDetail =
    seeded?.result?.group === summaryGroup?.slug &&
    seeded?.result?.cycle === summaryCycle?.slug
      ? seeded?.detail
      : undefined;
  const cycleDetail = useQuery({
    ...fundingCycleQuery(summaryGroup?.slug, summaryCycle?.slug),
    initialData: seededDetail,
  });
  const freshness = useQuery({
    queryKey: ['cycle-freshness', scopeGroup, scopeCycle],
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    enabled: Boolean(scopeGroup && scopeCycle),
    queryFn: async () =>
      (
        await axiosInstance.get<{
          final: boolean;
          stale: boolean;
          readAt: string | null;
          basis: string;
        }>('/actions-proposals/freshness', {
          params: { group: scopeGroup, cycle: scopeCycle },
        })
      ).data,
  });
  useEffect(() => {
    if (!result || isPlaceholderData || address !== effective) return;
    const correctedParams = new URLSearchParams(
      correctedProposalAddress(address, result),
    );
    if (
      correctedParams.has('page') &&
      correctedParams.get('page') !== String(result.current_page)
    )
      correctedParams.set('page', String(result.current_page));
    const corrected = correctedParams.toString();
    if (corrected !== address)
      router.replace(`?${corrected}`, { scroll: false });
  }, [result, isPlaceholderData, address, effective, router]);

  const change = (key: string, value: string) => {
    const target =
      key === 'group' ? menu.data?.find((g) => g.slug === value) : undefined;
    const next = changeProposalScope(effective, key, value, target);
    setNotice(
      key === 'group' && dropsSort(query.sort, target)
        ? t(
            isPaymentRecord(target?.mechanism.kind)
              ? 'sortRemoved'
              : 'incompatibleSort',
          )
        : '',
    );
    const targetQuery = new URLSearchParams(next);
    state.write(
      Object.fromEntries(
        [...new Set([...Object.keys(query), ...targetQuery.keys()])].map(
          (name) => [name, targetQuery.get(name) ?? undefined],
        ),
      ),
    );
  };
  const renderSummary = () => {
    if (!menu.data)
      return (
        <CycleSummaryCards
          groupName=""
          loading={!menu.isError}
          error={menu.isError}
        />
      );
    if (!summaryGroup || !summaryCycle) return null;
    let fallbackKind: CycleSummary['kind'] = 'closed-per-proposal';
    if (isPaymentRecord(summaryGroup.mechanism.kind))
      fallbackKind = 'historical-record';
    else if (summaryGroup.fundingModel === 'lump-sum')
      fallbackKind = 'lump-sum';
    else if (['open', 'not-started'].includes(summaryCycle.state))
      fallbackKind = 'open-per-proposal';
    return (
      <CycleSummaryRegion
        group={summaryGroup.slug}
        cycle={summaryCycle.slug}
        groupName={summaryGroup.name}
        cycleLabel={summaryCycle.label}
        fallbackKind={fallbackKind}
      />
    );
  };
  const selectedState = cycleDetail.data?.cycle.state ?? summaryCycle?.state;
  const cardContext: ProposalCardContext = result?.cardContext ?? {
    groupName: result?.groupName ?? '',
    cycleLabel: result?.cycleLabel ?? null,
    cycleState: selectedState ?? null,
    mechanism: 'none-published',
    hasAwardReports: false,
    programmeRecord: null,
  };
  // Say a group published nothing only when that is known, not while the menu is missing.
  const programme =
    cardContext.mechanism === 'operating-group' &&
    (result?.recordState === 'no-cycle' || summaryCycle?.hasRecords === false);
  const snapshotPending =
    selectedState === 'closed' &&
    supportsPoll(summaryGroup) &&
    cycleDetail.data?.cycle.snapshot === null;
  const paging = isFetching && isPlaceholderData;
  const cards = useRef<HTMLDivElement>(null);
  const discovery = JSON.stringify(
    Object.entries(query)
      .filter(([key]) => key !== 'page')
      .sort(([a], [b]) => a.localeCompare(b)),
  );
  const lastPage = useRef<{ discovery: string; page: number } | null>(null);
  useEffect(() => {
    if (
      !result ||
      isPlaceholderData ||
      isFetching ||
      error ||
      loading ||
      address !== effective
    )
      return;
    if (
      lastPage.current?.discovery === discovery &&
      lastPage.current.page !== result.current_page
    ) {
      // Let the pager finish restoring its own focus before moving into results.
      const frame = requestAnimationFrame(() => {
        cards.current
          ?.querySelector<HTMLAnchorElement>('[data-proposal-card] footer a')
          ?.focus();
        lastPage.current = { discovery, page: result.current_page };
      });
      return () => cancelAnimationFrame(frame);
    }
    lastPage.current = { discovery, page: result.current_page };
  }, [
    result,
    discovery,
    isPlaceholderData,
    isFetching,
    error,
    loading,
    address,
    effective,
  ]);
  const filters = useProposalFilters(group);
  const paymentRecord = isPaymentRecord(cardContext.mechanism);
  const countLabel = (list: CycleProposalList) => {
    if (paymentRecord) return 'withdrawalCount';
    return list.cycleTotals.offchainOnly === undefined &&
      countsOnchainRecords(list)
      ? 'onchainCount'
      : 'count';
  };
  const noMatches = tt(paymentRecord ? 'noWithdrawalsMatch' : 'noMatches');
  const applied = filters.flatMap((filter) => {
    const values = filterValues(query, filter.key);
    return values.length
      ? [
          tt('filterApplied', {
            filter: filter.label,
            values: values
              .map(
                (value) =>
                  filter.values.find((option) => option.value === value)
                    ?.label ?? value,
              )
              .join(', '),
          }),
        ]
      : [];
  });
  const clearFilters = () =>
    state.write(
      Object.fromEntries(
        ['search', ...filters.map((filter) => filter.key)].map((key) => [
          key,
          undefined,
        ]),
      ),
    );
  const noRecords =
    selectedState === 'open' && summaryCycle?.hasRecords === false;
  const sources = cycleDetail.data?.cycle.sources ?? group?.sources;
  const sourceNames =
    sources?.map((source) => source.label).join('; ') || tt('unknownSource');
  const page = result?.current_page ?? 1;
  const unavailable =
    Boolean(error) || Boolean(seeded && !seeded.result && !result);
  return (
    <div className="base_container text-text-primary gap-space-5 py-space-6 flex min-h-screen flex-col">
      <Breadcrumbs items={proposalListTrail(t)} />
      <header className="gap-space-2 flex flex-col">
        <h1 className="type-title-xl">{t('title')}</h1>
        <p className="type-body text-text-secondary">{t('introduction')}</p>
      </header>
      {(notice || correctionNotice(t, result)) && (
        <Alert kind="info" title={t('addressUpdated')}>
          {notice || correctionNotice(t, result)}
        </Alert>
      )}
      {group && menu.data && (
        <ProposalGroupCard
          group={group}
          groups={menu.data}
          cycle={cycleDetail.data?.cycle}
          cycleSlug={scopeCycle}
          cycleError={cycleDetail.isError}
          snapshotPending={snapshotPending}
          onChange={change}
        />
      )}
      {!group && menu.isPending && (
        <div data-slot="group-loading">
          <LoadingPlaceholder label={tt('loadingGroup')}>
            <Skeleton className="h-48 w-full" />
          </LoadingPlaceholder>
        </div>
      )}
      {selectedState !== 'open' && (
        <MandateActionCard mandate={cycleDetail.data?.mandateAction} compact />
      )}
      <div data-slot="cycle-summary" className="empty:hidden">
        {renderSummary()}
      </div>
      <div data-slot="cycle-figures" className="empty:hidden">
        <CycleFiguresRegion
          group={summaryGroup?.slug}
          cycle={summaryCycle?.slug}
          groupName={summaryGroup?.name ?? ''}
          steps={cycleDetail.data?.cycle.steps}
          groupReports={summaryGroup?.reportedFigures}
          seed={figuresSeed}
        />
      </div>
      {selectedState === 'closed' &&
        !cycleDetail.data?.cycle &&
        freshness.data?.basis !== 'upstream-sync' && (
          <p className="type-body-small">{tt('finalRecord')}</p>
        )}
      {freshness.data?.basis === 'upstream-sync' && freshness.data.readAt && (
        <p className="type-body-small text-text-secondary">
          {tt.rich(
            freshness.data.final ? 'upstreamFinalRead' : 'upstreamLastRead',
            {
              date: () => <DateValue value={freshness.data?.readAt ?? ''} />,
            },
          )}
        </p>
      )}
      {(selectedState === 'open' ||
        freshness.data?.basis === 'upstream-sync') &&
        freshness.data?.stale &&
        !freshness.data.final && (
          <Alert kind="warning" title={tt('staleTitle')}>
            {freshness.data.basis === 'upstream-sync'
              ? tt(
                  freshness.data.readAt ? 'upstreamStale' : 'upstreamNotSynced',
                )
              : tt.rich('staleBody', {
                  date: () =>
                    freshness.data.readAt ? (
                      <DateValue value={freshness.data.readAt} />
                    ) : (
                      tt('unknownDate')
                    ),
                  source: sourceNames,
                })}
          </Alert>
        )}
      {freshness.isError && (
        <Alert kind="warning" title={tt('freshnessUnavailable')}>
          {tt('freshnessUnavailableBody')}
        </Alert>
      )}
      {menu.isError && (
        <Alert kind="warning" title={tt('groupsUnavailable')}>
          {tt('groupsUnavailableBody')}
        </Alert>
      )}
      <div className="gap-space-5 flex min-w-0">
        <ProposalFilterRail {...state} group={group} />
        <div className="gap-space-5 flex min-w-0 flex-1 flex-col">
          <ProposalToolbar {...state} group={group} />
          <h2 className="sr-only">{tt('proposals')}</h2>
          <section
            data-slot="proposal-count-download"
            aria-label={tt('countsRegion')}
            className="gap-space-4 flex flex-wrap items-center justify-between"
          >
            <div
              role="status"
              aria-label={tt('resultStatus')}
              className="type-body-small"
            >
              {paging
                ? tt('loadingPage', { page: Number(query.page) || 1 })
                : null}
              {!paging && !unavailable && result && (
                <>
                  <p>{tt(countLabel(result), { count: result.total })}</p>
                  {result.total === 0 &&
                    !noRecords &&
                    result.recordState !== 'no-cycle' &&
                    !programme && <p>{noMatches}</p>}
                  {result.cycleTotals.offchainOnly !== undefined && (
                    <p className="text-text-secondary">
                      {tt('offchainOnly', {
                        count: result.cycleTotals.offchainOnly,
                      })}
                    </p>
                  )}
                  {result.cycleTotals.offchainOnly === undefined &&
                    countsOnchainRecords(result) && (
                      <p className="text-text-secondary">
                        {result.cycleTotals.submittedNotImported.value ===
                        undefined
                          ? tt('notImportedUnknown')
                          : tt('notImported', {
                              count:
                                result.cycleTotals.submittedNotImported.value,
                            })}
                      </p>
                    )}
                  {result.current_page > 1 && (
                    <p>{tt('pageLoaded', { page: result.current_page })}</p>
                  )}
                </>
              )}
            </div>
            <ProposalDownloadButton
              query={query}
              disabled={loading || unavailable || !result?.cycle}
            />
          </section>
          <div
            ref={cards}
            data-slot="proposal-cards"
            aria-busy={loading || paging}
            className="gap-space-5 flex flex-col"
          >
            {unavailable && (
              <div role="alert">
                <StatePanel
                  title={tt('listUnavailable')}
                  actions={[
                    {
                      children: tt('tryAgain'),
                      onClick: () => {
                        void refetch();
                      },
                    },
                  ]}
                >
                  {tt('listUnavailableBody')}
                </StatePanel>
              </div>
            )}
            {!unavailable && loading && (
              <LoadingPlaceholder label={tt('loading')}>
                <ProposalGridSkeleton />
              </LoadingPlaceholder>
            )}
            {!unavailable &&
              !loading &&
              result?.recordState === 'no-cycle' &&
              !programme && (
                <StatePanel title={tt('noCycle')}>
                  {tt('noCycleBody')}
                </StatePanel>
              )}
            {!unavailable &&
              !loading &&
              result &&
              result.recordState !== 'no-cycle' &&
              !programme &&
              !result.data.length &&
              (noRecords ? (
                <StatePanel title={tt('noRecords')}>
                  {tt('noRecordsBody')}
                </StatePanel>
              ) : (
                <StatePanel
                  title={noMatches}
                  actions={[
                    { children: tt('clearFilters'), onClick: clearFilters },
                  ]}
                >
                  <p>
                    {tt(
                      paymentRecord
                        ? 'noWithdrawalsMatchBody'
                        : 'noMatchesBody',
                    )}
                  </p>
                  {query.search && (
                    <p>{tt('searchApplied', { search: query.search })}</p>
                  )}
                  {applied.map((filter) => (
                    <p key={filter}>{filter}</p>
                  ))}
                </StatePanel>
              ))}
            {!unavailable &&
              !loading &&
              result &&
              (programme || Boolean(result.data.length)) && (
                <section data-content-reveal aria-label={cardT('records')}>
                  <ProposalCardList
                    proposals={result.data}
                    context={cardContext}
                    renderCard={(proposal) => (
                      <ConnectedProposalCard
                        proposal={proposal}
                        context={cardContext}
                        snapshotPending={snapshotPending}
                      />
                    )}
                  />
                </section>
              )}
          </div>
          {!unavailable && result && result.last_page > 1 && (
            <div
              data-slot="proposal-pager"
              aria-busy={paging}
              className="[&_a]:min-h-11 [&_a]:min-w-11 [&_button]:min-h-11 [&_button]:min-w-11"
            >
              <Pagination
                label={tt('pages')}
                page={page}
                pageCount={result.last_page}
                pageSize={12}
                compactOnMobile
                disabled={paging}
                onPageChange={(target) => state.write({ page: String(target) })}
                getHref={(target) =>
                  `?${editProposalQuery(effective, { page: String(target) })}`
                }
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
export default ProposalsPage;
