'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useGetActionsProposalsQuery } from '@/hooks/useGetActionsProposalsQuery';
import { ProposalDownloadButton } from '@/components/molecules/ProposalDownloadButton';
import { CycleProposalCard } from '@/components/molecules/CycleProposalCard';
import { Field } from '@/components/ui/Field';
import { SelectButton } from '@/components/ui/SelectButton';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import axiosInstance from '@/services/axiosInstance';
import type { CycleProposalList } from '@/services/requests/getActionsProposals';

type Group = {
  slug: string;
  name: string;
  cycles: { slug: string; label: string }[];
  filters: {
    key: string;
    label: string;
    values: { value: string; label: string }[];
  }[];
  mechanism: { kind: string };
};
const shared = new Set([
  'group',
  'cycle',
  'search',
  'sort',
  'order',
  'page',
  'onchain',
]);
const sorts = [
  { value: 'updatedAt', label: 'Last modified' },
  { value: 'alphabetical', label: 'Alphabetical' },
  { value: 'budget', label: 'Budget' },
];

function correctionNotice(result?: CycleProposalList) {
  const notices = [
    result?.corrections.group
      ? `Unknown group “${result?.corrections.group}”; showing ${result?.groupName}.`
      : '',
    result?.corrections.cycle
      ? `Unknown cycle “${result?.corrections.cycle}”; showing ${result?.cycleLabel ?? 'no dated cycle'}.`
      : '',
    result?.droppedFilters.length
      ? `Removed filters: ${result?.droppedFilters.join(', ')}.`
      : '',
  ].filter(Boolean);
  return notices.join(' ');
}

function ProposalsPage() {
  const params = useSearchParams();
  const router = useRouter();
  const query = Object.fromEntries(params.entries());
  const [notice, setNotice] = useState('');
  const {
    actionsProposals: result,
    isActionsProposalsLoading: loading,
    error,
  } = useGetActionsProposalsQuery(query, (data) => {
    const message = correctionNotice(data);
    if (message) setNotice(message);
  });
  const menu = useQuery({
    queryKey: ['funding-groups'],
    queryFn: async () =>
      (await axiosInstance.get<Group[]>('/funding-groups')).data,
  });
  const group = menu.data?.find(
    (g) => g.slug === (result?.group ?? query.group ?? 'intersect'),
  );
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
  const address = params.toString();
  useEffect(() => {
    if (!result) return;
    const corrected = new URLSearchParams(address);
    corrected.set('group', result.group);
    if (result.cycle) corrected.set('cycle', result.cycle);
    else corrected.delete('cycle');
    for (const key of result.droppedFilters) corrected.delete(key);
    if (corrected.toString() !== address)
      router.replace(`?${corrected}`, { scroll: false });
  }, [result, address, router]);

  const change = (key: string, value: string) => {
    const next = new URLSearchParams(address);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');
    if (key === 'group') {
      const target = menu.data?.find((g) => g.slug === value);
      if (
        target?.mechanism.kind !== 'drep-poll' &&
        ['pollYesShare', 'pollResponses'].includes(next.get('sort') ?? '')
      )
        next.delete('sort');
      next.delete('cycle');
      for (const name of [...next.keys()])
        if (!shared.has(name)) next.delete(name);
    }
    setNotice('');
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
  const page = result?.current_page ?? 1;
  return (
    <div className="base_container text-text-primary gap-space-5 py-space-6 flex min-h-screen flex-col">
      <header className="gap-space-2 flex flex-col">
        <h1 className="type-title-xl">Budget proposals</h1>
        <p className="type-body text-text-secondary">
          {result
            ? `${result.groupName} · ${result.cycleLabel ?? 'No dated cycle published'}`
            : 'Loading the group and cycle…'}
        </p>
        {result?.readAt && (
          <p className="type-body-small text-text-secondary">
            Snapshot read {result.readAt}. Titles are shown as published by
            their source.
          </p>
        )}
        {freshness.data?.final && (
          <p className="type-body-small">This cycle’s record is final.</p>
        )}
      </header>
      {(notice || correctionNotice(result)) && (
        <Alert kind="info" title="Address updated">
          {notice || correctionNotice(result)}
        </Alert>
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
        {menu.data && (
          <SelectButton
            label="Group"
            showLabel
            options={menu.data.map((g) => ({ value: g.slug, label: g.name }))}
            value={group?.slug ?? ''}
            onValueChange={(v) => change('group', v)}
          />
        )}
        {group && group.cycles.length > 0 && (
          <SelectButton
            label="Cycle"
            showLabel
            options={group.cycles.map((c) => ({
              value: c.slug,
              label: c.label,
            }))}
            value={query.cycle ?? result?.cycle ?? ''}
            onValueChange={(v) => change('cycle', v)}
          />
        )}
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
            group?.mechanism.kind === 'drep-poll'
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
        <Button type="submit">Apply search and filters</Button>
      </form>
      <section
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
  );
}
export default ProposalsPage;
