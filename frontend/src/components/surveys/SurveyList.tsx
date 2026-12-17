'use client';

import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { usePathname, useRouter } from 'next/navigation';
import { useDebouncedCallback } from 'use-debounce';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Link } from '@/navigation';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { SearchField } from '@/components/ui/SearchField';
import { SelectButton } from '@/components/ui/SelectButton';
import { ToggleFilterChip } from '@/components/ui/FilterChip';
import { StatePanel } from '@/components/ui/StatePanel';
import { Alert } from '@/components/ui/Alert';
import { Table, type TableColumn } from '@/components/ui/Table';
import { cx, focusRing } from '@/components/ui/classes';
import { DateValue } from '@/components/formatting/Values';
import { ActionListLoading } from '@/components/governance/ActionListLoading';
import { longDateValue } from '@/lib/valueFormatters';
import { getVerifiedRoles } from '@/auth/governanceSession';
import {
  DEFAULT_SURVEY_ORDER,
  parseSurveyListParams,
  surveyFiltered,
  surveyOrders,
  surveyRoles as roleFilters,
  surveySources,
  surveyStatuses,
  writeSurveyListParams,
  type SurveyListState,
} from '@/lib/surveyListParams';
import { getSurveys } from '@/services/requests/surveys';
import type {
  SurveyListPage,
  SurveyListRow,
} from '@/services/requests/surveys.contract';
import {
  surveyInvalidReasons,
  surveyPath,
  surveyQuestionTypes,
  surveyRoleKeys,
  surveyRoles,
  surveyRowKey,
  surveySealed,
  surveySealedUntil,
  surveyTypeKeys,
  surveyValidLinks,
} from './surveyRows';

import { GovtoolSurveyList, useGovtoolSurveyList } from './GovtoolSurveyList';

type Props = {
  state: SurveyListState;
  /** The first page read on the server; absent when only the browser can read it. */
  initial?: SurveyListPage;
};

const statusBadge = {
  open: 'success',
  closed: 'neutral',
  sealed: 'info',
  cancelled: 'danger',
  invalid: 'danger',
  unsupported: 'neutral',
} as const;

class SurveysUnavailable extends Error {}

/** The URL is the list's state: every filter, the search and the order (§6.1). */
function useSurveyListUrl(observed: SurveyListState) {
  const pathname = usePathname();
  const { push } = useRouter();
  const [isPending, startTransition] = useTransition();
  const current = writeSurveyListParams(observed).toString();
  const [pending, setPending] = useState<string | null>(null);
  const [seen, setSeen] = useState(current);
  if (seen !== current) {
    setSeen(current);
    setPending(null);
  }
  const state = parseSurveyListParams(new URLSearchParams(pending ?? current));
  const write = (changes: Partial<SurveyListState>) => {
    const next = writeSurveyListParams(state, changes).toString();
    if (next === (pending ?? current)) return;
    setPending(next);
    startTransition(() =>
      push(`${pathname}${next ? `?${next}` : ''}`, { scroll: false }),
    );
  };
  return { state, write, isPending };
}

export function SurveyList({ state: observed, initial }: Props) {
  const t = useTranslations('surveyList');
  const builder = useTranslations('surveyBuilder');
  const links = useTranslations('surveyLinks');
  const locale = useLocale();
  const { state, write, isPending } = useSurveyListUrl(observed);
  const key = writeSurveyListParams(observed).toString();
  const roles = useQuery({
    queryKey: ['voting-center', 'menu-roles'],
    queryFn: getVerifiedRoles,
    retry: false,
  });
  const signedIn =
    roles.isSuccess && Array.isArray(roles.data) && roles.data.length > 0;
  // A role refresh with unchanged owners must preserve the loaded pages.
  const owners =
    observed.mine && signedIn
      ? roles.data.map(({ credential }) => credential).sort()
      : null;
  const list = useInfiniteQuery({
    queryKey: ['surveys', 'list', key, owners],
    enabled:
      observed.source !== 'govtool' && (!observed.mine || roles.isSuccess),
    gcTime: observed.mine ? 0 : undefined,
    queryFn: async ({ pageParam, signal }) => {
      if (observed.mine && !signedIn) return { data: [], next_cursor: null };
      const read = await getSurveys(observed, {
        after: pageParam ?? undefined,
        signal,
      });
      if (read.kind !== 'ok') throw new SurveysUnavailable();
      return read.data;
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
    initialData: initial ? { pages: [initial], pageParams: [null] } : undefined,
    staleTime: 30_000,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const govtool = useGovtoolSurveyList(observed);
  const showGovtool =
    observed.source !== 'voting-center' && !observed.linked && !observed.mine;
  const govtoolHasRows = govtool.data?.pages.some(
    ({ data }) => data.length > 0,
  );

  const [draft, setDraft] = useState(observed.q);
  const [searchSource, setSearchSource] = useState(observed.q);
  if (searchSource !== observed.q && !isPending) {
    setSearchSource(observed.q);
    setDraft(observed.q);
  }
  const composing = useRef(false);
  const search = useDebouncedCallback((q: string) => write({ q }), 300);
  useEffect(() => () => search.cancel(), [search]);
  const change = (changes: Partial<SurveyListState>) => {
    search.cancel();
    write({ q: draft, ...changes });
  };
  const searchForm = useRef<HTMLFormElement>(null);
  const clear = () => {
    search.cancel();
    setDraft('');
    write({
      q: '',
      status: undefined,
      role: undefined,
      source: undefined,
      linked: false,
      mine: false,
    });
    searchForm.current?.querySelector('input')?.focus();
  };

  const rows = list.data?.pages.flatMap((page) => page.data) ?? [];
  const rolesFailed = observed.mine && roles.isError;
  const loading = !rolesFailed && (list.isPending || (isPending && !list.data));
  const failed = rolesFailed || (list.isError && !list.isFetchNextPageError);
  const filtered = surveyFiltered(observed);
  const roleWord = (role: keyof typeof surveyRoleKeys) =>
    t(`roleWord.${surveyRoleKeys[role]}`);
  const listFormat = new Intl.ListFormat(locale, {
    type: 'unit',
    style: 'short',
  });

  const title = (row: SurveyListRow) => (
    <Link
      href={surveyPath(row)}
      prefetch={false}
      className={cx(
        'type-body-strong rounded-small line-clamp-3 after:absolute after:inset-0 after:z-0',
        row.title ? 'text-action-primary' : 'text-text-secondary italic',
        focusRing,
      )}
    >
      {row.title ? (
        // Survey text is shown as written: plain text, never translated.
        <span translate="no">{row.title}</span>
      ) : (
        t('untitled')
      )}
    </Link>
  );
  const source = (row: SurveyListRow) => (
    <Badge kind="info" mark="square">
      {t(`sourceBadge.${row.source}`)}
    </Badge>
  );
  const who = (row: SurveyListRow) => {
    const words = listFormat.format(surveyRoles(row).map(roleWord));
    return (
      <p className="type-caption text-text-secondary">
        {words
          ? words.charAt(0).toLocaleUpperCase(locale) + words.slice(1)
          : t('noRoles')}
      </p>
    );
  };
  const questions = (row: SurveyListRow) => {
    const types = surveyQuestionTypes(row).map((type) =>
      t(`type.${surveyTypeKeys[type]}`),
    );
    const count = row.question_count ?? 0;
    return (
      <p className="type-body-small">
        {types.length
          ? t('questions', { count, types: listFormat.format(types) })
          : t('questionCount', { count })}
      </p>
    );
  };
  const status = (row: SurveyListRow) => {
    const kind = row.status ?? (row.valid ? undefined : 'invalid');
    // A status the read did not give is not guessed.
    if (!kind) return <span className="text-text-secondary">—</span>;
    const epoch = row.end_epoch;
    let line: ReactNode = null;
    if (kind === 'open') {
      const closesAt = row.closes_at;
      if (epoch === null) line = t('noEnd');
      else if (closesAt)
        line = t.rich('closesWhen', {
          epoch,
          when: () => <DateValue value={closesAt * 1000} hideEpoch />,
        });
      else line = t('closes', { epoch });
    } else if (kind === 'closed')
      line =
        epoch === null
          ? null
          : t(row.final ? 'closedFinal' : 'closedChecking', { epoch });
    else if (kind === 'sealed')
      line = epoch === null ? null : t('closedSealed', { epoch });
    else if (kind === 'cancelled') line = t('cancelledLine');
    else if (kind === 'invalid') {
      const reason = surveyInvalidReasons.find(
        (item) => item === row.invalid_reason,
      );
      line = t(`invalidReason.${reason ?? 'unknown'}`);
    } else line = t('unsupportedLine');
    return (
      <div className="gap-space-2 flex flex-col items-start">
        <Badge kind={statusBadge[kind]}>
          {t(`statusBadge.${kind}`, { version: row.spec_version ?? '?' })}
        </Badge>
        {line ? (
          <p className="type-caption text-text-secondary">{line}</p>
        ) : null}
      </div>
    );
  };
  const answers = (row: SurveyListRow) => {
    const received = row.answers_received ?? 0;
    const counted = row.answers_counted ?? 0;
    const sealed = surveySealed(row);
    const opened = row.reveal_status === 'opened';
    let figure: string;
    if (row.status === 'unsupported' || row.status === 'invalid')
      figure = t('notCounted');
    else if (row.status === 'cancelled')
      figure = t('answersCancelled', { count: received });
    else if (sealed && !opened)
      figure = t('answersSealed', { count: received });
    else figure = t('answersCounted', { count: counted });
    const until = surveySealedUntil(row);
    let visibility = t('public');
    if (sealed) {
      if (opened) visibility = t('sealedOpened');
      else if (until)
        visibility = t('sealedUntil', {
          date: longDateValue(until, locale) ?? '',
        });
      else visibility = t('sealed');
    }
    return (
      <div className="flex flex-col">
        <p className="type-body-small">{figure}</p>
        <p className="type-caption text-text-secondary">{visibility}</p>
      </div>
    );
  };
  const linked = (row: SurveyListRow) => (
    <p className="type-body-small">
      {t('linkedCount', { count: surveyValidLinks(row) })}
    </p>
  );
  const columns: TableColumn<SurveyListRow>[] = [
    {
      key: 'survey',
      header: t('columns.survey'),
      width: '30%',
      cell: (row) => (
        <div className="gap-space-2 flex min-w-0 flex-col items-start">
          {title(row)}
          {source(row)}
          {who(row)}
        </div>
      ),
    },
    {
      key: 'questions',
      header: t('columns.questions'),
      width: '17%',
      cell: questions,
    },
    { key: 'status', header: t('columns.status'), width: '24%', cell: status },
    {
      key: 'answers',
      header: t('columns.answers'),
      width: '17%',
      cell: answers,
    },
    { key: 'linked', header: t('columns.linked'), width: '12%', cell: linked },
  ];

  const orderLabel = t(`order.${observed.order}`);
  let statusText = '';
  if (list.data)
    statusText = t(list.hasNextPage ? 'countMore' : 'count', {
      count: rows.length,
      order: orderLabel,
    });
  if (isPending || list.isFetching) statusText = t('loading');

  const renderResults = () => {
    if (loading) return <ActionListLoading label={t('loading')} />;
    if (failed || !list.data)
      return (
        <div role="alert">
          <StatePanel
            headingLevel={2}
            title={t('unavailable')}
            actions={[
              {
                children: t('retry'),
                variant: 'secondary',
                onClick: () =>
                  void (rolesFailed ? roles.refetch() : list.refetch()),
                disabled: list.isFetching,
              },
            ]}
          >
            {t('failureHelp')}
          </StatePanel>
        </div>
      );
    if (showGovtool && !rows.length) {
      if (govtool.isPending) return <ActionListLoading label={t('loading')} />;
      if (govtoolHasRows || govtool.isError) return null;
    }
    if (!rows.length)
      return (
        <StatePanel
          headingLevel={2}
          title={t(filtered ? 'nothingMatches' : 'empty')}
          actions={
            filtered
              ? [{ children: t('clear'), variant: 'secondary', onClick: clear }]
              : []
          }
        >
          {t(filtered ? 'noMatchHelp' : 'emptyHelp')}
        </StatePanel>
      );
    return (
      <Table
        caption={t('results')}
        // The enclosing results section is already this landmark.
        scrollRegion={false}
        columns={columns}
        rows={rows}
        getRowKey={surveyRowKey}
        tableFrom="lg"
        cardColumns={2}
        getRowClassName={() => 'bg-surface-raised relative isolate'}
        renderCard={(row) => (
          <div className="gap-space-3 flex min-w-0 flex-col">
            <div className="gap-space-2 flex flex-wrap items-center">
              {source(row)}
            </div>
            {title(row)}
            {who(row)}
            {questions(row)}
            {status(row)}
            {answers(row)}
            {linked(row)}
          </div>
        )}
      />
    );
  };

  return (
    <div
      data-survey-list
      className="gap-space-6 pb-space-9 flex min-w-0 flex-col"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="type-body text-text-secondary max-w-[80ch]">
          {t('lead')}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button href="/cardano-governance-surveys/link" variant="secondary">
            {links('check')}
          </Button>
          <Button href="/cardano-governance-surveys/new">
            {builder('create')}
          </Button>
        </div>
      </div>
      <div className="gap-space-3 flex min-w-0 flex-col">
        <form
          ref={searchForm}
          role="search"
          aria-label={t('search')}
          className="min-w-0 lg:max-w-[50%]"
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
            maxLength={256}
            value={draft}
            autoComplete="off"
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
        <div className="gap-space-3 flex min-w-0 flex-wrap items-center">
          <SelectButton
            label={t('filters.status')}
            showLabel
            value={state.status ?? 'any'}
            options={[
              { value: 'any', label: t('filters.any') },
              ...surveyStatuses.map((value) => ({
                value,
                label: t(`statusOption.${value}`),
              })),
            ]}
            onValueChange={(value) =>
              change({ status: surveyStatuses.find((item) => item === value) })
            }
          />
          <SelectButton
            label={t('filters.role')}
            showLabel
            value={state.role === undefined ? 'any' : String(state.role)}
            options={[
              { value: 'any', label: t('filters.anyRole') },
              ...roleFilters.map((value) => ({
                value: String(value),
                label: t(`roleOption.${surveyRoleKeys[value]}`),
              })),
            ]}
            onValueChange={(value) =>
              change({
                role: roleFilters.find((item) => String(item) === value),
              })
            }
          />
          <SelectButton
            label={t('filters.source')}
            showLabel
            value={state.source ?? 'any'}
            options={[
              { value: 'any', label: t('filters.anySource') },
              ...surveySources.map((value) => ({
                value,
                label:
                  value === 'govtool'
                    ? t('govtool.heading')
                    : t(`sourceBadge.${value}`),
              })),
            ]}
            onValueChange={(value) =>
              change({ source: surveySources.find((item) => item === value) })
            }
          />
          <ToggleFilterChip
            label={t('filters.linked')}
            pressed={state.linked}
            onPressedChange={(linked) => change({ linked })}
          />
          {signedIn && (
            <ToggleFilterChip
              label={t('filters.mine')}
              pressed={state.mine}
              onPressedChange={(mine) => change({ mine })}
            />
          )}
          <SelectButton
            label={t('filters.order')}
            showLabel
            value={state.order}
            options={surveyOrders.map((value) => ({
              value,
              label: t(`order.${value}`),
            }))}
            onValueChange={(value) =>
              change({
                order:
                  surveyOrders.find((item) => item === value) ??
                  DEFAULT_SURVEY_ORDER,
              })
            }
          />
          {(draft || surveyFiltered(state)) && (
            <Button variant="text" onClick={clear}>
              {t('clear')}
            </Button>
          )}
        </div>
      </div>
      {showGovtool && (
        <GovtoolSurveyList
          selected={observed.source === 'govtool'}
          list={govtool}
        />
      )}
      {observed.source === 'govtool' && (observed.linked || observed.mine) && (
        <StatePanel headingLevel={2} title={t('govtool.empty')}>
          {t('noMatchHelp')}
        </StatePanel>
      )}
      {observed.source !== 'govtool' && (
        <section
          aria-label={t('results')}
          className="gap-space-4 flex min-w-0 flex-col [overflow-anchor:none]"
        >
          {!loading &&
            (rows.length > 0 ||
              !showGovtool ||
              (govtool.isSuccess && !govtoolHasRows)) && (
              <p role="status" className="type-body-small text-text-secondary">
                {statusText}
              </p>
            )}
          <div>{renderResults()}</div>
          {list.isFetchNextPageError && (
            <Alert kind="danger" title={t('moreFailed')}>
              {t('failureHelp')}
            </Alert>
          )}
          {!failed && list.data && list.hasNextPage && (
            <div>
              <Button
                variant="secondary"
                onClick={() => void list.fetchNextPage()}
                disabled={list.isFetchingNextPage}
              >
                {list.isFetchingNextPage ? t('loadingMore') : t('more')}
              </Button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
