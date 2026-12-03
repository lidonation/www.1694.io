'use client';
import { CycleFiguresRegion } from '@/components/budget/CycleFigures';
import type { CycleFiguresSeed } from '@/services/cycleFigures.schema';
import { useProposalUrl } from '@/hooks/useProposalUrl';
import { useProposalTranslations } from '@/hooks/useProposalTranslations';
import {
  ProposalToolbar,
  ProposalFilterRail,
} from '@/components/molecules/ProposalToolbar';
import { Pagination } from '@/components/ui/Pagination';
import { countsOnchainRecords, editProposalQuery } from '@/lib/proposalToolbar';
import { useEffect, useState } from 'react';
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
import {
  changeProposalScope,
  correctedProposalAddress,
  dropsPollSort,
  resolveProposalScope,
} from '@/lib/proposalScope';
import type { FundingGroup, ProposalFrameSeed } from '@/lib/fundingGroups';
import { fundingCycleQuery } from '@/hooks/useFundingCycle';
import { useGetActionsProposalsQuery } from '@/hooks/useGetActionsProposalsQuery';
import { ProposalDownloadButton } from '@/components/molecules/ProposalDownloadButton';
import { useProposalCardTranslations } from '@/components/budget/useProposalCardTranslations';
import { ProposalCardList } from '@/components/budget/ProposalCardList';
import { ConnectedProposalCard } from '@/components/budget/ConnectedProposalCard';
import { Alert } from '@/components/ui/Alert';
import axiosInstance from '@/services/axiosInstance';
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
      (await axiosInstance.get<FundingGroup[]>('/funding-groups')).data,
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
        }>('/actions-proposals/freshness', {
          params: { group: scopeGroup, cycle: scopeCycle },
        })
      ).data,
  });
  useEffect(() => {
    if (!result || address !== effective) return;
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
  }, [result, address, effective, router]);

  const change = (key: string, value: string) => {
    const target =
      key === 'group' ? menu.data?.find((g) => g.slug === value) : undefined;
    const next = changeProposalScope(effective, key, value, target);
    setNotice(
      key === 'group' && dropsPollSort(query.sort, target)
        ? t('incompatibleSort')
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
    let fallbackKind: 'lump-sum' | 'open-per-proposal' | 'closed-per-proposal' =
      'closed-per-proposal';
    if (summaryGroup.fundingModel === 'lump-sum') fallbackKind = 'lump-sum';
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
  const cardContext: ProposalCardContext = result?.cardContext ?? {
    groupName: result?.groupName ?? '',
    cycleLabel: result?.cycleLabel ?? null,
    cycleState: null,
    mechanism: 'none-published',
    hasAwardReports: false,
    programmeRecord: null,
  };
  const programme = cardContext.mechanism === 'operating-group';
  const page = result?.current_page ?? 1;
  const unavailable =
    Boolean(error) || Boolean(seeded && !seeded.result && !result);
  return (
    <div className="base_container text-text-primary gap-space-5 py-space-6 flex min-h-screen flex-col">
      <Breadcrumbs
        items={[
          { label: t('home'), href: '/' },
          { label: t('proposals') },
          { label: t('offChain') },
        ]}
      />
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
          onChange={change}
        />
      )}
      <MandateActionCard mandate={cycleDetail.data?.mandateAction} compact />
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
      {freshness.data?.final && !cycleDetail.data?.cycle && (
        <p className="type-body-small">This cycle’s record is final.</p>
      )}
      {freshness.data?.stale && (
        <Alert kind="warning" title="Data may be stale">
          This open cycle has been flagged for a source update.
        </Alert>
      )}
      {freshness.isError && (
        <Alert kind="warning" title="Freshness unavailable">
          The cycle’s freshness could not be checked.
        </Alert>
      )}
      {menu.isError && (
        <Alert kind="warning" title="Group controls unavailable">
          The group record could not be loaded. Please reload to retry.
        </Alert>
      )}
      <div className="gap-space-5 flex min-w-0">
        <ProposalFilterRail {...state} group={group} />
        <div className="gap-space-5 flex min-w-0 flex-1 flex-col">
          <ProposalToolbar {...state} group={group} />
          <h2 className="sr-only">{tt('proposals')}</h2>
          <section
            data-slot="proposal-count-download"
            aria-label="Cycle counts and download"
            className="gap-space-4 flex flex-wrap items-center justify-between"
          >
            {result && (
              <div aria-live="polite" className="type-body-small">
                <p>
                  {tt(countsOnchainRecords(result) ? 'onchainCount' : 'count', {
                    count: result.total,
                  })}
                </p>
                {countsOnchainRecords(result) && (
                  <p className="text-text-secondary">
                    {result.cycleTotals.submittedNotImported.value === undefined
                      ? tt('notImportedUnknown')
                      : tt('notImported', {
                          count: result.cycleTotals.submittedNotImported.value,
                        })}
                  </p>
                )}
              </div>
            )}
            <ProposalDownloadButton
              query={query}
              disabled={loading || unavailable || !result?.cycle}
            />
          </section>
          <div data-slot="proposal-cards" className="gap-space-5 flex flex-col">
            {unavailable && (
              <Alert kind="danger" title="Proposal source unavailable">
                This cycle’s list could not be loaded. No missing record is
                shown as zero.
              </Alert>
            )}
            {!unavailable && loading && (
              <p aria-live="polite">Loading proposals…</p>
            )}
            {!unavailable &&
              !loading &&
              result?.recordState === 'no-cycle' &&
              !programme && (
                <p>No source-dated cycle is published for this group yet.</p>
              )}
            {!unavailable &&
              !loading &&
              result?.recordState !== 'no-cycle' &&
              !programme &&
              !result?.data.length && <p>No proposals match your criteria.</p>}
            {!unavailable &&
              !loading &&
              result &&
              (programme || Boolean(result.data.length)) && (
                <section aria-label={cardT('records')}>
                  <ProposalCardList
                    proposals={result.data}
                    context={cardContext}
                    renderCard={(proposal) => (
                      <ConnectedProposalCard
                        proposal={proposal}
                        context={cardContext}
                      />
                    )}
                  />
                </section>
              )}
          </div>
          {result && result.last_page > 1 && (
            <div
              data-slot="proposal-pager"
              className="[&_a]:min-h-11 [&_a]:min-w-11 [&_button]:min-h-11 [&_button]:min-w-11"
            >
              <Pagination
                label={tt('pages')}
                page={page}
                pageCount={result.last_page}
                pageSize={12}
                compactOnMobile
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
