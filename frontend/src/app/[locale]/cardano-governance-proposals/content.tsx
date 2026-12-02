'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useFrameTranslations } from '@/components/proposals/useFrameTranslations';
import {
  CycleSummaryCards,
  CycleSummaryRegion,
} from '@/components/budget/CycleSummary';
import { ProposalGroupCard } from '@/components/proposals/ProposalGroupCard';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import {
  changeProposalScope,
  correctedProposalAddress,
  dropsPollSort,
  supportsPoll,
} from '@/lib/proposalScope';
import type {
  FundingGroup,
  FundingCycle,
  ProposalFrameSeed,
} from '@/lib/fundingGroups';
import { useGetActionsProposalsQuery } from '@/hooks/useGetActionsProposalsQuery';
import { ProposalDownloadButton } from '@/components/molecules/ProposalDownloadButton';
import { CycleProposalCard } from '@/components/molecules/CycleProposalCard';
import { Field } from '@/components/ui/Field';
import { SelectButton } from '@/components/ui/SelectButton';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import axiosInstance from '@/services/axiosInstance';
import type { CycleProposalList } from '@/services/requests/getActionsProposals';

const sorts = [
  { value: 'updatedAt', label: 'Last modified' },
  { value: 'alphabetical', label: 'Alphabetical' },
  { value: 'budget', label: 'Budget' },
];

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

function ProposalsPage({ seed }: { seed?: ProposalFrameSeed } = {}) {
  const t = useFrameTranslations();
  const params = useSearchParams();
  const router = useRouter();
  const query = Object.fromEntries(params.entries());
  const address = params.toString();
  const seeded =
    seed?.query === new URLSearchParams(query).toString() ? seed : undefined;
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
  });
  const group = menu.data?.find(
    (g) => g.slug === (result?.group ?? query.group),
  );
  const summaryGroup =
    menu.data?.find((g) => g.slug === (query.group ?? 'intersect')) ??
    menu.data?.find((g) => g.slug === 'intersect');
  const summaryCycle =
    summaryGroup?.cycles.find((c) => c.slug === query.cycle) ??
    summaryGroup?.cycles.find((c) => c.slug === summaryGroup.defaultCycle);
  const cycleDetail = useQuery({
    queryKey: ['funding-cycle', summaryGroup?.slug, summaryCycle?.slug],
    enabled: Boolean(summaryGroup && summaryCycle),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    queryFn: async () =>
      (
        await axiosInstance.get<{ cycle: FundingCycle }>(
          `/funding-groups/${encodeURIComponent(summaryGroup!.slug)}/cycles/${encodeURIComponent(summaryCycle!.slug)}`,
        )
      ).data,
    initialData: seeded?.detail,
  });
  const freshness = useQuery({
    queryKey: ['cycle-freshness', result?.group, result?.cycle],
    enabled: Boolean(result?.cycle),
    queryFn: async () =>
      (
        await axiosInstance.get<{
          final: boolean;
          stale: boolean;
          readAt: string | null;
        }>('/actions-proposals/freshness', {
          params: { group: result!.group, cycle: result!.cycle },
        })
      ).data,
  });
  useEffect(() => {
    if (!result) return;
    const corrected = correctedProposalAddress(address, result);
    if (corrected !== address)
      router.replace(`?${corrected}`, { scroll: false });
  }, [result, address, router]);

  const change = (key: string, value: string) => {
    const target =
      key === 'group' ? menu.data?.find((g) => g.slug === value) : undefined;
    const next = changeProposalScope(address, key, value, target);
    setNotice(
      key === 'group' && dropsPollSort(query.sort, target)
        ? t('incompatibleSort')
        : '',
    );
    router.replace(`?${next}`, { scroll: false });
  };
  const apply = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = new URLSearchParams(address);
    const data = new FormData(event.currentTarget);
    for (const key of ['search', ...(group?.filters.map((f) => f.key) ?? [])]) {
      const value = String(data.get(key) ?? '');
      if (value) next.set(key, value);
      else next.delete(key);
    }
    next.delete('page');
    setNotice('');
    router.replace(`?${next}`, { scroll: false });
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
  const page = result?.current_page ?? 1;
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
          cycleSlug={result?.cycle}
          cycleError={cycleDetail.isError}
          onChange={change}
        />
      )}
      <div data-slot="mandate-action" className="empty:hidden" />
      <div data-slot="cycle-summary" className="empty:hidden">
        {renderSummary()}
      </div>
      <div data-slot="cycle-figures" className="empty:hidden" />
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
      <form
        data-slot="proposal-toolbar"
        onSubmit={apply}
        aria-label="Proposal controls"
        className="gap-space-3 flex flex-wrap items-end"
      >
        <Field
          label="Search proposals"
          type="search"
          key={`search/${query.search ?? ''}`}
          name="search"
          defaultValue={query.search ?? ''}
        />
        <SelectButton
          label="On chain"
          showLabel
          options={[
            { value: 'all', label: 'All' },
            { value: 'linked', label: 'Linked' },
            { value: 'not-linked', label: 'Not linked' },
          ]}
          value={query.onchain ?? 'all'}
          onValueChange={(v) => change('onchain', v === 'all' ? '' : v)}
        />
        <SelectButton
          label="Sort"
          showLabel
          options={
            supportsPoll(group)
              ? [...sorts, { value: 'pollYesShare', label: 'Poll yes share' }]
              : sorts
          }
          value={query.sort ?? 'updatedAt'}
          onValueChange={(v) => change('sort', v)}
        />
        <SelectButton
          label="Order"
          options={[
            { value: 'desc', label: 'Descending' },
            { value: 'asc', label: 'Ascending' },
          ]}
          value={query.order ?? 'desc'}
          onValueChange={(v) => change('order', v)}
        />
        {group?.filters.map((filter) => (
          <Field
            label={filter.label}
            description={`Comma-separated: ${filter.values.map((v) => v.value).join(', ')}`}
            key={`${group.slug}/${filter.key}/${query[filter.key] ?? ''}`}
            name={filter.key}
            defaultValue={query[filter.key] ?? ''}
          />
        ))}
        <Button type="submit" variant="secondary">
          Apply search and filters
        </Button>
      </form>
      <section
        data-slot="proposal-count-download"
        aria-label="Cycle counts and download"
        className="gap-space-4 flex flex-wrap items-center justify-between"
      >
        {result && (
          <p className="type-body-small">
            {result.total} matches · {result.cycleTotals.onchain} proposals with
            an on-chain record in this cycle ·{' '}
            {result.cycleTotals.submittedNotImported.value ?? 'not imported'}{' '}
            submitted without an imported off-chain record
          </p>
        )}
        <ProposalDownloadButton
          query={query}
          disabled={loading || Boolean(error) || !result?.cycle}
        />
      </section>
      <div data-slot="proposal-cards" className="gap-space-5 flex flex-col">
        {error && (
          <Alert kind="danger" title="Proposal source unavailable">
            This cycle’s list could not be loaded. No missing record is shown as
            zero.
          </Alert>
        )}
        {!error && loading && <p aria-live="polite">Loading proposals…</p>}
        {!error && !loading && result?.recordState === 'no-cycle' && (
          <p>No source-dated cycle is published for this group yet.</p>
        )}
        {!error &&
          !loading &&
          result?.recordState !== 'no-cycle' &&
          !result?.data.length && <p>No proposals match your criteria.</p>}
        {!error && !loading && Boolean(result?.data.length) && (
          <ul className="gap-space-5 tablet:grid-cols-2 desktop:grid-cols-3 grid grid-cols-1">
            {result?.data.map((proposal) => (
              <li key={proposal.id} className="min-w-0">
                <CycleProposalCard proposal={proposal} />
              </li>
            ))}
          </ul>
        )}
      </div>
      <div data-slot="proposal-pager" className="empty:hidden">
        {result && result.last_page > 1 && (
          <nav
            aria-label="Proposal pages"
            className="gap-space-4 flex items-center"
          >
            <Button
              variant="secondary"
              disabled={page <= 1}
              onClick={() => change('page', String(page - 1))}
            >
              Previous page
            </Button>
            <span>
              Page {page} of {result.last_page}
            </span>
            <Button
              variant="secondary"
              disabled={page >= result.last_page}
              onClick={() => change('page', String(page + 1))}
            >
              Next page
            </Button>
          </nav>
        )}
      </div>
    </div>
  );
}
export default ProposalsPage;
