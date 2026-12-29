'use client';

import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { useGetDRepGovActionsVotesQuery } from '@/hooks/useGetDRepGovActionsVotesQuery';
import { drepLookupId } from '@/lib/drepLookupId';
import { actionAnchorId, drepVoteReference } from '@/lib/governanceReference';
import {
  ACTION_STATUSES,
  ACTION_TYPES,
  VOTE_FILTERS,
  rationaleKey,
  readVotesState,
  votesHref,
  votesRequest,
} from '@/lib/drepVotes';
import { locateDRepGovAction } from '@/services/requests/getDRepGovActionsVotes';
import { VoteRationaleEntry, VotesOwnerBand } from './OwnerVoteRationale';
import { BudgetBallotRows } from './BudgetBallotRows';
import { useSavedView } from '@/lib/offline/savedView';
import { useDrepBudgetBallots } from '@/hooks/useDrepBudgetBallots';
import { VoteSplitBar } from './VoteSplitBar';
import { GovernanceReferenceCard } from '@/components/governance/GovernanceReferenceCard';
import { GovernanceTallyRecovery } from '@/components/governance/GovernanceTallyRecovery';
import { SelectButton } from '@/components/ui/SelectButton';
import { Pagination } from '@/components/ui/Pagination';
import { ChainSourceNotice } from '@/components/timeline/ChainSourceNotice';
import { StatePanel } from '@/components/ui/StatePanel';
import { Skeleton } from '@/components/ui/LoadingPlaceholder';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { focusRing } from '@/components/ui/classes';
import { votesFreshness } from '@/lib/votesFreshness';
import { DateValue } from '@/components/formatting/Values';
import {
  DREP_VOTES_PAGE_SIZE,
  type DRepGovActionsVotes,
} from '../../../types/drep-votes';
import type { VotesOpening, VotesState } from '../../../types/votes-tab';

export function VotesTab({
  drepId,
  opening,
}: {
  drepId: string;
  opening: VotesOpening;
}) {
  const recoveryFocus = useRef(false);
  const tab = useRef<HTMLDivElement>(null);
  const params = useSearchParams();
  const state = readVotesState(new URLSearchParams(params.toString()));
  const seed = opening.request === votesRequest(state) ? opening : undefined;
  useEffect(() => {
    if (!state.action && recoveryFocus.current) {
      recoveryFocus.current = false;
      tab.current?.querySelector<HTMLElement>('[role="combobox"]')?.focus();
    }
  }, [state.action]);
  return (
    <div ref={tab}>
      {state.action ? (
        <TargetVotes
          key={`${drepId}:${state.action}`}
          drepId={drepId}
          state={state}
          opening={seed}
          onRecordRecovery={() => {
            recoveryFocus.current = true;
          }}
        />
      ) : (
        <ListVotes key={drepId} drepId={drepId} state={state} opening={seed} />
      )}
    </div>
  );
}

function ListVotes({
  drepId,
  state,
  opening,
}: {
  drepId: string;
  state: VotesState;
  opening?: VotesOpening;
}) {
  const query = useGetDRepGovActionsVotesQuery(
    drepId,
    state.page,
    DREP_VOTES_PAGE_SIZE,
    state.filters,
    {
      initialData: opening?.page,
      // The off-chain-only view shows ballots alone, so skip the on-chain read.
      enabled: !opening?.failed && state.source !== 'offchain',
    },
  );
  return (
    <VotesComposition
      drepId={drepId}
      state={state}
      data={query.govActions}
      busy={query.isGovActionsFetching}
      error={
        Boolean(query.govActionsError) ||
        Boolean(opening?.failed && !query.govActions)
      }
      retry={() => void query.retryGovActions({ cancelRefetch: false })}
      rationales={opening?.rationales}
      placeholder={query.isPlaceholderData}
      offChain
    />
  );
}

function TargetVotes({
  drepId,
  state,
  opening,
  onRecordRecovery,
}: {
  drepId: string;
  state: VotesState;
  opening?: VotesOpening;
  onRecordRecovery: () => void;
}) {
  const path = usePathname();
  const focused = useRef(false);
  const root = useRef<HTMLElement>(null);
  useEffect(
    () => () => {
      focused.current = false;
    },
    [],
  );
  const action = state.action!;
  const query = useQuery({
    queryKey: ['drep-votes-target', drepId, action],
    queryFn: ({ signal }) => {
      const lookupId = drepLookupId(drepId);
      return locateDRepGovAction(lookupId, action, signal);
    },
    initialData: opening?.location,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    enabled: !opening?.failed,
  });
  const location = query.data;
  const page = location?.found ? location.page : undefined;
  useEffect(() => {
    if (!page) {
      if (Object.keys(state.filters).length > 0) {
        window.history.replaceState(
          window.history.state,
          '',
          `${path}?${new URLSearchParams({ action })}#${encodeURIComponent(actionAnchorId(action))}`,
        );
      }
      return;
    }
    if (focused.current || query.isFetching) return;
    const node = Array.from(
      root.current?.querySelectorAll<HTMLElement>('article') ?? [],
    ).find((article) => article.id === actionAnchorId(action));
    if (!node) return;
    const frame = requestAnimationFrame(() => {
      focused.current = true;
      const next = new URLSearchParams({
        action,
        page: String(page.currentPage),
      });
      window.history.replaceState(
        window.history.state,
        '',
        `${path}?${next}#${encodeURIComponent(actionAnchorId(action))}`,
      );
      node.focus({ preventScroll: true });
      node.scrollIntoView({ block: 'start', behavior: 'instant' });
    });
    return () => cancelAnimationFrame(frame);
  }, [action, page, path, state.filters, query.isFetching]);
  return (
    <VotesComposition
      drepId={drepId}
      state={{ ...state, filters: {}, page: page?.currentPage ?? state.page }}
      data={page}
      busy={query.isFetching}
      error={query.isError || Boolean(opening?.failed && !location)}
      retry={() => void query.refetch({ cancelRefetch: false })}
      rootRef={root}
      target={action}
      absent={location?.found === false}
      indexedMiss={
        location?.found === false && location.history === 'unverified'
      }
      onRecordRecovery={onRecordRecovery}
      rationales={opening?.rationales}
    />
  );
}

export interface VotesCompositionProps {
  drepId?: string;
  state: VotesState;
  data?: DRepGovActionsVotes;
  busy: boolean;
  error: boolean;
  retry: () => void;
  target?: string;
  absent?: boolean;
  indexedMiss?: boolean;
  placeholder?: boolean;
  rationales?: Record<string, unknown>;
  recovery?: ReactNode;
  onRecordRecovery?: () => void;
  rootRef?: RefObject<HTMLElement | null>;
  /** Off-chain Ekklesia ballots join the list, with a Source filter. */
  offChain?: boolean;
}

// #332 owns the detailed state matrix inside this composition, not a second shell.
export function VotesComposition({
  drepId,
  state,
  data,
  busy,
  error,
  retry,
  target,
  absent,
  indexedMiss,
  placeholder,
  rationales = {},
  recovery,
  onRecordRecovery,
  rootRef,
  offChain = false,
}: VotesCompositionProps) {
  const localRoot = useRef<HTMLElement>(null);
  const root = rootRef ?? localRoot;
  useEffect(() => {
    root.current?.setAttribute('data-votes-hydrated', 'true');
  }, [root]);
  const t = useTranslations('votesTab');
  const r = useTranslations('votesRecovery');
  const [now, setNow] = useState(Date.now);
  const recoveryFocus = useRef(false);
  const retrying = useRef(false);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (busy) return;
    retrying.current = false;
    if (recoveryFocus.current) {
      recoveryFocus.current = false;
      if (document.activeElement === document.body)
        root.current
          ?.querySelector<HTMLElement>('[data-votes-heading]')
          ?.focus();
    }
  }, [busy, data, error, root]);
  const checkAgain = () => {
    if (busy || retrying.current) return;
    retrying.current = true;
    recoveryFocus.current =
      root.current?.contains(document.activeElement) ?? false;
    retry();
  };
  const focusFilter = () =>
    root.current?.querySelector<HTMLElement>('[role="combobox"]')?.focus();
  const labels = useTranslations('governanceReference');
  const timeline = useTranslations('timeline');
  const ballots = useDrepBudgetBallots(
    drepId ?? '',
    offChain && state.source !== 'onchain',
  );
  const path = usePathname();
  const router = useRouter();
  const href = (page: number) => votesHref(path, state, { page });
  const fields = [
    {
      key: 'vote' as const,
      label: t('vote'),
      options: [
        { value: 'all', label: t('allVotes') },
        ...VOTE_FILTERS.map((value) => ({ value, label: t(value) })),
      ],
    },
    {
      key: 'actionType' as const,
      label: t('actionType'),
      options: [
        { value: 'all', label: t('allTypes') },
        ...ACTION_TYPES.map((value) => ({
          value,
          label: labels(`type.${value}`),
        })),
      ],
    },
    {
      key: 'status' as const,
      label: t('status'),
      options: [
        { value: 'all', label: t('allStatuses') },
        ...ACTION_STATUSES.map((value) => ({
          value,
          label: labels(
            value === 'voting_open' ? 'status.votingOpen' : `status.${value}`,
          ),
        })),
      ],
    },
  ];
  let update: ReactNode = timeline('unknownUpdate');
  if (data?.chainEpoch !== undefined && data.chainEpoch !== null)
    update = timeline('noUpdate', { epoch: data.chainEpoch });
  if (data?.updatedAt)
    update = (
      <>
        {timeline('updated')}{' '}
        <DateValue value={data.updatedAt} epoch={data.epoch} />
      </>
    );
  const rows = data?.data ?? [];
  const current = !placeholder && data;
  // A saved copy is judged as it was when it was saved (#897).
  const saved = useSavedView();
  const freshness = votesFreshness(data, saved?.savedAt ?? now);
  const filtered = Object.keys(state.filters).length > 0;
  const pageEnd = Boolean(
    current && rows.length === 0 && state.page > Math.max(1, data.totalPages),
  );
  const noMatches = Boolean(
    current && rows.length === 0 && !pageEnd && filtered,
  );
  const referenceMissing = rows.some((row) => {
    const reference = drepVoteReference(row);
    return !reference.found || !reference.title;
  });
  // An indexed record has no ledger-wide coverage; label it, never as complete.
  const indexed = data?.history === 'unverified';
  const emptyKey = indexed ? 'indexedEmpty' : 'empty';
  let countText = t('loading');
  if (data) {
    const notices = [t('count', { count: data.totalItems })];
    if (indexed) notices.push(r('historyUnverified'));
    if (busy) notices.push(r('checking'));
    else {
      if (error) notices.push(r('refreshFailed'));
      if (freshness === 'stale') notices.push(r('stale'));
      if (freshness === 'unknown') notices.push(r('freshnessUnknown'));
      if (referenceMissing) notices.push(r('referenceMissing'));
      if (!data.totals) notices.push(r('recordUnavailable'));
      if (current && rows.length === 0) {
        if (pageEnd) notices.push(t('pageUnavailable'));
        else if (noMatches) notices.push(r('noMatches'));
        else notices.push(r(emptyKey));
      }
    }
    countText = notices.join(' · ');
  } else if (error || absent) {
    let failure = t('failed');
    if (target) failure = t('lookupFailed');
    if (absent) failure = t('actionUnavailable');
    countText = `${t('countUnavailable')} · ${failure}`;
  }
  let emptyTitle = r(emptyKey);
  let emptyDetail = r(indexed ? 'indexedEmptyDetail' : 'emptyDetail');
  if (noMatches) {
    emptyTitle = r('noMatches');
    emptyDetail = r('noMatchesDetail');
  }
  if (pageEnd) {
    emptyTitle = t('pageUnavailable');
    emptyDetail = t('pageUnavailableDetail');
  }
  let panel = recovery;
  if (panel === undefined) {
    if (error && !data)
      panel = (
        <StatePanel
          title={t(target ? 'lookupFailed' : 'failed')}
          actions={[
            {
              children: busy ? r('checkingShort') : t('retry'),
              variant: 'secondary',
              disabled: busy,
              onClick: checkAgain,
            },
          ]}
        >
          {t('failedDetail')}
        </StatePanel>
      );
    else if (absent)
      panel = (
        <StatePanel
          title={t('actionUnavailable')}
          actions={[
            {
              children: t('showRecord'),
              variant: 'secondary',
              onClick: () => {
                onRecordRecovery?.();
                focusFilter();
                router.push(votesHref(path, { page: 1, filters: {} }), {
                  scroll: false,
                });
              },
            },
          ]}
        >
          {indexedMiss ? r('indexedMiss') : t('actionUnavailableDetail')}
        </StatePanel>
      );
    else if (!busy && current && rows.length === 0)
      panel = (
        <StatePanel
          title={emptyTitle}
          actions={
            pageEnd || noMatches
              ? [
                  {
                    children: pageEnd ? r('firstPage') : r('clearFilters'),
                    variant: 'secondary',
                    onClick: () => {
                      focusFilter();
                      router.push(
                        pageEnd
                          ? href(1)
                          : votesHref(path, { page: 1, filters: {} }),
                        { scroll: false },
                      );
                    },
                  },
                ]
              : []
          }
        >
          {emptyDetail}
        </StatePanel>
      );
  }
  // Ballots carry no action type or status, and their votes are per proposal.
  const offChainOnly = offChain && state.source === 'offchain';
  // The off-chain-only view has no pages, so a stale ?page= must not blank it.
  const showBallots = Boolean(
    offChain &&
    drepId &&
    state.source !== 'onchain' &&
    (offChainOnly || state.page === 1) &&
    !Object.keys(state.filters).length,
  );
  if (offChainOnly) {
    panel = null;
    countText = ballots.data
      ? t('offChainCount', { count: ballots.data.length })
      : t('loading');
    if (ballots.data && Object.keys(state.filters).length)
      countText = `${countText} · ${r('noMatches')}`;
  }
  const warning = data && (busy || error || freshness !== 'current');
  let warningTitle = r('freshnessUnknown');
  if (freshness === 'stale') warningTitle = r('stale');
  if (error) warningTitle = r('refreshFailed');
  if (busy) warningTitle = r('checking');
  return (
    <section
      ref={root}
      className="text-text-primary gap-space-4 flex min-w-0 flex-col"
      aria-label={t('title')}
    >
      <ChainSourceNotice update={update} />
      <h2
        tabIndex={-1}
        data-votes-heading=""
        className={`type-title-md ${focusRing}`}
      >
        {t('title')}
      </h2>
      {drepId ? <VotesOwnerBand drepId={drepId} /> : null}
      {warning ? (
        <Alert kind="warning" announce={false} title={warningTitle}>
          <span>
            {r('retained')} {update}
          </span>{' '}
          <Button variant="text" disabled={busy} onClick={checkAgain}>
            {busy ? r('checkingShort') : r('checkAgain')}
          </Button>
        </Alert>
      ) : null}
      {referenceMissing ? (
        <Alert kind="warning" announce={false} title={r('referenceMissing')}>
          {r('referenceDetail')}
        </Alert>
      ) : null}
      <div className="wide:gap-space-7 wide:grid-cols-[minmax(0,1fr)_18.75rem] gap-space-5 grid min-w-0 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="gap-space-4 flex min-w-0 flex-col lg:col-start-1 lg:row-start-1">
          <div
            className={
              offChain
                ? 'gap-space-3 grid min-w-0 md:grid-cols-2 xl:grid-cols-4'
                : 'gap-space-3 grid min-w-0 md:grid-cols-3'
            }
            data-votes-filters=""
          >
            {fields.map((field) => (
              <div
                className="min-w-0 [&_[data-slot=trigger]]:w-full"
                key={field.key}
              >
                <SelectButton
                  label={field.label}
                  showLabel
                  labelAboveOnMobile
                  options={field.options}
                  value={state.filters[field.key] ?? 'all'}
                  onValueChange={(value) => {
                    const next = { ...state.filters };
                    if (value === 'all') delete next[field.key];
                    else Object.assign(next, { [field.key]: value });
                    router.push(votesHref(path, state, { filters: next }), {
                      scroll: false,
                    });
                  }}
                />
              </div>
            ))}
            {offChain ? (
              <div className="min-w-0 [&_[data-slot=trigger]]:w-full">
                <SelectButton
                  label={t('source')}
                  showLabel
                  labelAboveOnMobile
                  options={[
                    { value: 'all', label: t('allSources') },
                    { value: 'onchain', label: t('onChain') },
                    { value: 'offchain', label: t('offChain') },
                  ]}
                  value={state.source ?? 'all'}
                  onValueChange={(value) =>
                    router.push(
                      votesHref(path, state, {
                        source:
                          value === 'onchain' || value === 'offchain'
                            ? value
                            : null,
                      }),
                      { scroll: false },
                    )
                  }
                />
              </div>
            ) : null}
          </div>
          <p
            className="type-body-small text-text-secondary"
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            {countText}
          </p>
          <div
            className="gap-space-4 flex min-w-0 flex-col"
            aria-busy={busy}
            data-votes-results=""
          >
            {panel}
            {!offChainOnly && !data && busy && !error
              ? Array.from({ length: DREP_VOTES_PAGE_SIZE }, (_, index) => (
                  <div
                    key={index}
                    data-votes-skeleton=""
                    className="border-border-subtle bg-surface-raised rounded-large gap-space-4 p-space-5 flex flex-col border"
                  >
                    <Skeleton className="h-5 w-1/3" />
                    <Skeleton className="h-8 w-3/4" />
                    <Skeleton className="h-12 w-full" />
                    <Skeleton className="h-20 w-full" />
                  </div>
                ))
              : null}
            <ol
              role="list"
              className="gap-space-4 flex min-w-0 list-none flex-col p-0"
            >
              {(offChainOnly ? [] : rows).map((action) => {
                const reference = drepVoteReference(action);
                const muted = reference.vote === 'notVoted';
                return (
                  <li key={reference.id}>
                    <GovernanceReferenceCard
                      reference={reference}
                      actions={
                        drepId ? (
                          <VoteRationaleEntry
                            drepId={drepId}
                            action={action}
                            available={!busy && !placeholder && !error}
                          />
                        ) : undefined
                      }
                      muted={muted}
                      initialRationale={
                        reference.rationale
                          ? rationales[
                              rationaleKey(
                                reference.rationale.url,
                                reference.rationale.hash,
                              )
                            ]
                          : undefined
                      }
                      rationaleExpanded={target === reference.id}
                      tally={
                        <GovernanceTallyRecovery
                          proposalId={action.proposal_id}
                          tally={action}
                          infoAction={reference.type === 'info_action'}
                          muted={muted}
                        />
                      }
                    />
                  </li>
                );
              })}
              {showBallots && drepId ? (
                <BudgetBallotRows drepId={drepId} />
              ) : null}
            </ol>
          </div>
          {!offChainOnly &&
          data &&
          data.totalPages > 0 &&
          state.page <= data.totalPages ? (
            <Pagination
              page={state.page}
              pageCount={data.totalPages}
              pageSize={DREP_VOTES_PAGE_SIZE}
              getHref={href}
              onPageChange={(page) =>
                router.push(href(page), { scroll: false })
              }
              compactOnMobile
              disabled={busy || Boolean(placeholder)}
            />
          ) : null}
        </div>
        <div className="type-body-small text-text-secondary border-border-subtle pt-space-4 border-t lg:hidden">
          <h3 className="type-title-sm text-text-primary mb-space-2">
            {t('where')}
          </h3>
          <p>
            {t('whereChain')} {t('whereMetadata')} {t('whereTallies')}{' '}
            {t('whereLinks')}
          </p>
        </div>
        <aside
          className="lg:sticky-rail gap-space-4 order-first flex min-w-0 flex-col lg:order-none lg:col-start-2 lg:row-start-1"
          aria-label={t('record')}
        >
          {!data && busy && !error ? (
            <div
              data-record-loading=""
              aria-busy="true"
              className="border-border-subtle bg-surface-raised rounded-large gap-space-4 p-space-5 flex flex-col border"
            >
              <h3 className="type-title-sm">{t('record')}</h3>
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-20 w-full" />
            </div>
          ) : (
            <VotingRecord data={data} />
          )}
          {data && !data.totals ? (
            <Button variant="secondary" disabled={busy} onClick={checkAgain}>
              {busy ? r('checkingShort') : r('checkAgain')}
            </Button>
          ) : null}
          <div className="border-border-subtle bg-surface-raised rounded-large gap-space-3 p-space-5 hidden flex-col border lg:flex">
            <h3 className="type-title-sm">{t('where')}</h3>
            <p className="type-body-small text-text-secondary">
              {t('whereChain')}
            </p>
            <p className="type-body-small text-text-secondary">
              {t('whereMetadata')}
            </p>
            <p className="type-body-small text-text-secondary">
              {t('whereTallies')}
            </p>
            <p className="type-body-small text-text-secondary">
              {t('whereLinks')}
            </p>
          </div>
        </aside>
      </div>
    </section>
  );
}

export function VotingRecord({ data }: { data?: DRepGovActionsVotes }) {
  const r = useTranslations('votesRecovery');
  const t = useTranslations('votesTab');
  const format = useFormatter();
  const totals = data?.totals;
  const values = totals
    ? ([
        { key: 'yes', count: totals.yes, tone: 'bg-status-success' },
        { key: 'no', count: totals.no, tone: 'bg-status-danger' },
        { key: 'abstain', count: totals.abstain, tone: 'bg-text-secondary' },
        {
          key: 'didNotVote',
          count: totals.didNotVote,
          tone: 'bg-border-control',
        },
      ] as const)
    : [];
  return (
    <div
      className="border-border-subtle bg-surface-raised rounded-large gap-space-3 p-space-5 flex min-w-0 flex-col border"
      data-voting-record=""
    >
      <h3 className="type-title-sm">{t('record')}</h3>
      <p className="type-caption-strong text-text-secondary">{t('scope')}</p>
      <p className="type-body-small text-text-secondary">
        {data?.history === 'unverified' ? r('indexedScope') : t('scopeDetail')}
      </p>
      {totals && (
        <>
          <p className="type-body-strong">
            {t('sentence', { votes: totals.votes, actions: totals.actions })}
          </p>
          {totals.actions > 0 && (
            <VoteSplitBar
              data-record-bar=""
              className="gap-space-1"
              segmentClassName="rounded-pill"
              segments={values}
            />
          )}
          {totals.actions === 0 && (
            <p className="type-body-small text-text-secondary">
              {t('noClosedActions')}
            </p>
          )}
          <dl className="gap-space-3 grid grid-cols-2">
            {values.map((v) => (
              <div key={v.key}>
                <dt className="type-caption text-text-secondary">{t(v.key)}</dt>
                <dd className="type-mono">{format.number(v.count)}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
      {!totals && (
        <>
          <p className="type-body-strong">{r('recordUnavailable')}</p>
          <p className="type-body-small text-text-secondary">
            {t('recordUnavailable')}
          </p>
        </>
      )}
    </div>
  );
}
