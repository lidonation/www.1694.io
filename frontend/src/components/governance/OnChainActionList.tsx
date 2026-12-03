'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useDebouncedCallback } from 'use-debounce';
import { useRouter } from 'next/navigation';
import { Link } from '@/navigation';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { SearchField } from '@/components/ui/SearchField';
import { SelectButton } from '@/components/ui/SelectButton';
import { Pagination } from '@/components/ui/Pagination';
import { Table, type TableColumn } from '@/components/ui/Table';
import { cx, focusRing } from '@/components/ui/classes';
import type { StatusKind, BadgeMark } from '@/components/ui/feedback.types';
import { DateValue, useAdaFormatter } from '@/components/formatting/Values';
import { lovelaceAdaValue } from '@/lib/valueFormatters';
import { headerDestinations } from '@/components/layout/header.types';
import {
  actionTypes,
  actionStatuses,
  actionListSorts,
  writeActionListParams,
  type ActionListState,
} from '@/lib/governanceActionParams';
import { useActionListUrl } from '@/hooks/useActionListUrl';
import type { GovernanceActionsPage } from '@/services/requests/governanceActions.contract';
import { ActionId } from './ActionId';
import { StatePanel } from '@/components/ui/StatePanel';
import { Alert } from '@/components/ui/Alert';
import { ActionListLoading } from './ActionListLoading';
import type { ActionListProps } from './actionListStates.types';

const governanceActionPath = headerDestinations.onChain;
const statusMarks: Record<Action['status'], BadgeMark> = {
  voting: 'ring',
  ratified: 'dot',
  enacted: 'dot',
  expired: 'dash',
  dropped: 'square',
};

type Action = GovernanceActionsPage['data'][number];
const typeKeys = {
  'treasury-withdrawal': 'treasury_withdrawals',
  'parameter-change': 'parameter_change',
  'hard-fork': 'hard_fork_initiation',
  'committee-update': 'new_committee',
  'new-constitution': 'new_constitution',
  'no-confidence': 'no_confidence',
  info: 'info_action',
} as const;
const statusKinds: Record<Action['status'], StatusKind> = {
  voting: 'info',
  ratified: 'success',
  enacted: 'success',
  expired: 'neutral',
  dropped: 'neutral',
};

export function OnChainActionList({
  state: observedState,
  result,
  network = 'mainnet',
  loading = false,
  dropped = [],
}: ActionListProps) {
  const t = useTranslations('governanceActionList');
  const reference = useTranslations('governanceReference');
  const locale = useLocale();
  const formatAda = useAdaFormatter();
  const { refresh } = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const retry = () => startRefresh(() => refresh());
  const results = useRef<HTMLElement>(null);
  const previousState = useRef(observedState);
  useEffect(() => {
    const previous = previousState.current;
    previousState.current = observedState;
    if (
      previous.page === observedState.page ||
      previous.q !== observedState.q ||
      previous.type !== observedState.type ||
      previous.status !== observedState.status ||
      previous.sort !== observedState.sort ||
      result.kind !== 'ok'
    )
      return;
    const selector = window.matchMedia('(min-width: 1024px)').matches
      ? 'table tbody a'
      : 'ul li a';
    results.current?.querySelector<HTMLAnchorElement>(selector)?.focus();
  }, [observedState, result]);
  const normalized = writeActionListParams(observedState).toString();
  const hasDropped = dropped.length > 0;
  useEffect(() => {
    if (!hasDropped) return;
    // Normalize without refetching: keep the server-rendered explanation visible.
    window.history.replaceState(
      window.history.state,
      '',
      `${window.location.pathname}${normalized ? `?${normalized}` : ''}${window.location.hash}`,
    );
  }, [hasDropped, normalized]);
  const { state, write, isPending, externalSearch } =
    useActionListUrl(observedState);
  const [draft, setDraft] = useState(externalSearch.query);
  const [source, setSource] = useState(externalSearch);
  if (source !== externalSearch) {
    setSource(externalSearch);
    setDraft(externalSearch.query);
  }
  const composing = useRef(false);
  const searchForm = useRef<HTMLFormElement>(null);
  const search = useDebouncedCallback((q: string) => write({ q }), 300);
  useEffect(() => {
    search.cancel();
  }, [externalSearch, search]);
  useEffect(() => () => search.cancel(), [search]);
  const change = (changes: Partial<ActionListState>) => {
    search.cancel();
    write({ q: draft, ...changes });
  };
  const clear = () => {
    search.cancel();
    setDraft('');
    write({ q: '', type: undefined, status: undefined });
    searchForm.current?.querySelector('input')?.focus();
  };
  const [lastRead, setLastRead] = useState({
    result,
    stale:
      result.kind === 'ok' && result.data.stale === true ? result.data : null,
  });
  let retained = lastRead.stale;
  if (lastRead.result !== result) {
    if (result.kind === 'ok')
      retained =
        result.data.stale === true
          ? result.data
          : result.data.stale === false
            ? null
            : retained;
    setLastRead({ result, stale: retained });
  }
  const data = result.kind === 'ok' ? result.data : retained;
  const stale = data?.stale === true || retained !== null;
  const failed = !loading && result.kind !== 'ok';
  const busy = loading || isPending || refreshing;
  const typeLabel = (type: Action['type']) =>
    reference(`type.${typeKeys[type]}`);
  const statusLabel = (status: Action['status']) =>
    status === 'voting' ? t('inVoting') : reference(`status.${status}`);
  const title = (row: Action, card = false) => (
    <Link
      href={`${governanceActionPath}/${encodeURIComponent(row.id)}`}
      prefetch={false}
      title={row.title ?? undefined}
      className={cx(
        'type-body-strong rounded-small after:absolute after:inset-0 after:z-0',
        card ? 'line-clamp-3' : 'line-clamp-2',
        row.title ? 'text-action-primary' : 'text-text-secondary',
        focusRing,
      )}
    >
      <span {...(row.title ? { lang: 'und', translate: 'no' as const } : {})}>
        {row.title ?? reference('titleUnavailable')}
      </span>
    </Link>
  );
  const identity = (row: Action) => (
    <div className="w-fit max-w-full [&_button]:relative [&_button]:z-10">
      <ActionId
        id={row.id}
        displayId={`${row.txHash.slice(0, 8)}…#${row.certIndex}`}
        copiedMessage={t('copied')}
      />
    </div>
  );
  const status = (row: Action) => (
    <Badge kind={statusKinds[row.status]} mark={statusMarks[row.status]}>
      {statusLabel(row.status)}
    </Badge>
  );
  const date = (row: Action) => {
    const epoch =
      row.status === 'voting' ? row.expirationEpoch : row.statusEpoch;
    return (
      <p className="type-caption text-text-secondary mt-space-2">
        {epoch === null
          ? t('dateUnavailable')
          : t(`date.${row.status}`, { epoch })}
        {' · '}
        <DateValue
          value={row.status === 'voting' ? row.expirationDate : row.statusDate}
          hideEpoch
        />
      </p>
    );
  };
  const group = (row: Action) =>
    row.group ? (
      <div lang="und" translate="no">
        <p className="type-body-small">{row.group.name}</p>
        <p className="type-caption text-text-secondary">
          {row.cycle?.label}
          {row.isMandate ? (
            <span lang={locale} translate="yes">
              {row.cycle ? ' · ' : ''}
              {t('mandate')}
            </span>
          ) : null}
        </p>
      </div>
    ) : (
      <span role="img" aria-label={t('noGroup')}>
        —
      </span>
    );
  const withdrawal = (row: Action) =>
    row.type === 'treasury-withdrawal'
      ? formatAda(lovelaceAdaValue(row.withdrawalTotalLovelace), 'list')
      : '—';
  const columns: TableColumn<Action>[] = [
    {
      key: 'action',
      header: t('columns.action'),
      width: '34%',
      cell: (row) => (
        <div className="gap-space-1 flex min-w-0 flex-col">
          {title(row)}
          {identity(row)}
        </div>
      ),
    },
    {
      key: 'type',
      header: t('columns.type'),
      width: '15%',
      cell: (row) => <Badge kind="neutral">{typeLabel(row.type)}</Badge>,
    },
    {
      key: 'status',
      header: t('columns.status'),
      width: '21%',
      cell: (row) => (
        <>
          {status(row)}
          {date(row)}
        </>
      ),
    },
    { key: 'group', header: t('columns.group'), width: '17%', cell: group },
    {
      key: 'withdrawal',
      header: t('columns.withdrawal'),
      width: '13%',
      align: 'end',
      mono: true,
      cell: withdrawal,
    },
  ];
  const pageHref = (page: number) => {
    const query = writeActionListParams(observedState, { page }).toString();
    return `/${locale}${governanceActionPath}${query ? `?${query}` : ''}`;
  };
  const filtered = Boolean(observedState.type || observedState.status);
  let count = '';
  if (data) {
    count = t(filtered ? 'matchCount' : 'count', { count: data.totalItems });
    if (observedState.q)
      count = t('queryCount', {
        count: data.totalItems,
        query: observedState.q,
      });
  }
  const renderResults = () => {
    if (loading) return <ActionListLoading label={t('loading')} />;
    if (!data)
      return (
        <div role="alert">
          <StatePanel
            headingLevel={2}
            title={t('unavailable')}
            actions={[
              {
                children: t('retry'),
                variant: 'secondary',
                onClick: retry,
                disabled: busy,
              },
            ]}
          >
            {t('failureHelp')}
          </StatePanel>
        </div>
      );
    if (!data.data.length)
      return (
        <StatePanel
          headingLevel={2}
          title={t(observedState.q || filtered ? 'nothingMatches' : 'empty')}
          actions={
            observedState.q || filtered
              ? [{ children: t('clear'), variant: 'secondary', onClick: clear }]
              : []
          }
        >
          {t(
            observedState.q || filtered
              ? 'noMatchHelp'
              : network === 'preview'
                ? 'emptyPreviewHelp'
                : 'emptyHelp',
          )}
        </StatePanel>
      );
    return (
      <Table
        caption={t('results')}
        columns={columns}
        rows={data.data}
        getRowKey={(row) => row.id}
        tableFrom="lg"
        cardColumns={2}
        getRowClassName={() => 'bg-surface-raised relative isolate'}
        renderCard={(row) => (
          <div className="gap-space-3 flex min-w-0 flex-col">
            <div className="gap-space-2 flex flex-wrap items-center">
              <Badge kind="neutral">{typeLabel(row.type)}</Badge>
              {status(row)}
            </div>
            {title(row, true)}
            {identity(row)}
            {date(row)}
            {group(row)}
            <p className="type-mono text-end">{withdrawal(row)}</p>
          </div>
        )}
      />
    );
  };
  return (
    <div
      data-on-chain-list
      className="gap-space-6 pb-space-9 flex min-w-0 flex-col"
    >
      <header className="gap-space-3 flex max-w-[80ch] flex-col items-start">
        <p className="type-body text-text-secondary">{t('lead')}</p>
        <Link
          href={`${headerDestinations.cip1694}#governance-actions`}
          className={cx(
            'type-body text-action-primary rounded-small underline underline-offset-4',
            focusRing,
          )}
        >
          {t('what')}
        </Link>
      </header>
      {data && !failed && (
        <div
          className="type-caption text-text-secondary gap-space-2 flex flex-wrap items-center"
          data-action-source
        >
          <Badge
            kind={network === 'preview' ? 'warning' : 'info'}
            mark="square"
          >
            {t(network === 'preview' ? 'sourcePreview' : 'sourceMainnet')}
          </Badge>
          <span>
            {data.epoch === null
              ? t('epochUnavailable')
              : t('epoch', { epoch: data.epoch })}
            {' · '}
            {t.rich('updated', {
              date: () => <DateValue value={data.updatedAt} hideEpoch />,
            })}
          </span>
        </div>
      )}
      {data && stale && (
        <div
          className="gap-space-3 flex flex-col items-start"
          data-action-stale
        >
          <Badge kind="warning">{t('stale')}</Badge>
          <p className="type-body-small text-text-secondary">
            {t('staleHelp')}
          </p>
          {failed && (
            <p className="type-caption text-text-secondary">
              {data.epoch === null
                ? t('epochUnavailable')
                : t('epoch', { epoch: data.epoch })}
            </p>
          )}
          <Button variant="secondary" onClick={retry} disabled={busy}>
            {t('checkAgain')}
          </Button>
        </div>
      )}
      {hasDropped && (
        <Alert kind="warning" title={t('droppedTitle')}>
          {t('droppedHelp', { values: dropped.join(', ') })}
        </Alert>
      )}
      {failed && data && (
        <Alert kind="danger" title={t('unavailable')}>
          {t('failureHelp')}
        </Alert>
      )}
      <div className="gap-space-3 grid min-w-0 lg:grid-cols-[minmax(0,1fr)_auto]">
        <form
          ref={searchForm}
          role="search"
          aria-label={t('search')}
          className="min-w-0"
          onSubmit={(event) => {
            event.preventDefault();
            if (!composing.current) {
              search.cancel();
              write({ q: draft });
            }
          }}
        >
          <SearchField
            label={t('search')}
            placeholder={t('search')}
            name="q"
            maxLength={512}
            value={draft}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="search"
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
              write({ q: '' });
            }}
          />
        </form>
        <div className="gap-space-3 flex min-w-0 flex-wrap items-center lg:col-start-1 lg:row-start-2">
          <SelectButton
            label={t('columns.type')}
            showLabel
            value={state.type ?? 'any'}
            options={[
              { value: 'any', label: t('any') },
              ...actionTypes.map((value) => ({
                value,
                label: typeLabel(value),
              })),
            ]}
            onValueChange={(value) =>
              change({ type: actionTypes.find((type) => type === value) })
            }
          />
          <SelectButton
            label={t('columns.status')}
            showLabel
            value={state.status ?? 'any'}
            options={[
              { value: 'any', label: t('any') },
              ...actionStatuses.map((value) => ({
                value,
                label: statusLabel(value),
              })),
            ]}
            onValueChange={(value) =>
              change({
                status: actionStatuses.find((status) => status === value),
              })
            }
          />
          {(draft || state.type || state.status) && (
            <Button variant="text" onClick={clear}>
              {t('clear')}
            </Button>
          )}
        </div>
        <div className="gap-space-3 flex min-w-0 flex-wrap items-center lg:col-start-2 lg:row-start-1 lg:justify-end">
          <span className="type-label text-text-secondary">{t('sortBy')}</span>
          <SelectButton
            label={t('sortBy')}
            value={state.sort}
            options={actionListSorts.map((value) => ({
              value,
              label: t(`sort.${value}`),
            }))}
            onValueChange={(value) =>
              change({
                sort:
                  actionListSorts.find((sort) => sort === value) ?? 'newest',
              })
            }
          />
        </div>
      </div>
      <section
        ref={results}
        aria-label={t('results')}
        className="gap-space-4 flex min-w-0 flex-col [overflow-anchor:none]"
      >
        {!loading && (
          <p role="status" className="type-body-small text-text-secondary">
            {busy
              ? t(
                  state.page !== observedState.page ? 'loadingPage' : 'loading',
                  { page: state.page },
                )
              : failed
                ? ''
                : count}
          </p>
        )}
        {renderResults()}
        {data && data.totalPages > 1 && (
          <Pagination
            page={data.currentPage}
            pageCount={data.totalPages}
            pageSize={data.itemsPerPage}
            getHref={pageHref}
            compactOnMobile
            onPageChange={(page) => {
              search.cancel();
              write({ page });
            }}
            disabled={busy}
          />
        )}
      </section>
    </div>
  );
}
