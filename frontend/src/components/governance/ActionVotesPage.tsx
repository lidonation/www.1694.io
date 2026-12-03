'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useDebouncedCallback } from 'use-debounce';
import { SearchField } from '@/components/ui/SearchField';
import { SelectButton } from '@/components/ui/SelectButton';
import { Button } from '@/components/ui/Button';
import { Pagination } from '@/components/ui/Pagination';
import { Badge } from '@/components/ui/Badge';
import { StatePanel } from '@/components/ui/StatePanel';
import { DateValue } from '@/components/formatting/Values';
import { useFeatureTranslations } from '@/hooks/useFeatureTranslations';
import { useActionVotesUrl } from '@/hooks/useActionVotesUrl';
import english from '../../../messages/governance-action-votes.en.json';
import type { ActionVotesPageProps } from '@/lib/actionVotesPage.types';
import {
  ACTION_VOTES_PAGE_SIZE,
  parseActionVotesParams,
  actionVoteSorts,
  actionVotes,
  writeActionVotesParams,
  type ActionVotesState,
} from '@/lib/governanceActionParams';
import { votesCast } from '@/lib/actionVoters';
import { VotingBodySwitch } from './VotingBodySwitch';
import { ActionVotesTable } from './ActionVotesTable';
import { ActionListLoading } from './ActionListLoading';

export function ActionVotesPage({
  actionId,
  bodies,
  state: observed,
  result,
  loading = false,
  freshness,
  network = 'mainnet',
}: ActionVotesPageProps) {
  const t = useFeatureTranslations('governanceActionVotes', english);
  const shared = useTranslations('governanceActionVoters');
  const list = useTranslations('governanceActionList');
  const { refresh } = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const defaultBody = bodies[0] ?? 'dreps';
  const { state, write, href, isPending, externalSearch } = useActionVotesUrl(
    observed,
    defaultBody,
  );
  const [draft, setDraft] = useState(externalSearch.query);
  const [source, setSource] = useState(externalSearch);
  if (source !== externalSearch) {
    setSource(externalSearch);
    setDraft(externalSearch.query);
  }
  const composing = useRef(false);
  const search = useDebouncedCallback((q: string) => write({ q }), 300);
  useEffect(() => {
    search.cancel();
  }, [externalSearch, search]);
  useEffect(() => () => search.cancel(), [search]);
  useEffect(() => {
    const parsed = parseActionVotesParams(
      new URLSearchParams(window.location.search),
      defaultBody,
    );
    const allowed = bodies.includes(parsed.state.body);
    if (!parsed.dropped.length && allowed) return;
    if (!allowed) parsed.state.body = defaultBody;
    const query = writeActionVotesParams(
      parsed.state,
      {},
      defaultBody,
    ).toString();
    window.history.replaceState(
      window.history.state,
      '',
      `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`,
    );
  }, [bodies, defaultBody]);
  const change = (changes: Partial<ActionVotesState>) => {
    search.cancel();
    write({ q: draft, ...changes });
  };
  const clear = () => {
    setDraft('');
    change({ q: '', vote: undefined });
  };
  const data = result.kind === 'ok' ? result.data : null;
  const failed = !loading && result.kind !== 'ok';
  const busy = loading || isPending || refreshing;
  const options = bodies.map((body) => ({
    body,
    cast: data?.counts[body] ? votesCast(data.counts[body]) : null,
  }));
  const known =
    options.length > 0 && options.every((option) => option.cast !== null);
  const empty = known && options.every((option) => option.cast === 0);
  const filtered = !!(observed.q || observed.vote);
  const count = data?.meta.totalItems ?? 0;
  let countLabel = t('count', {
    body: observed.body,
    count: data?.counts[observed.body]
      ? votesCast(data.counts[observed.body])
      : 0,
    members:
      observed.body === 'committee' && data?.counts.committee
        ? votesCast(data.counts.committee) + data.counts.committee.didNotVote
        : 0,
  });
  if (observed.vote) countLabel = t('matches', { count });
  if (observed.q) countLabel = list('queryCount', { count, query: observed.q });
  const renderResults = () => {
    if (busy) return <ActionListLoading label={t('loading')} />;
    if (failed)
      return (
        <StatePanel
          headingLevel={2}
          title={shared('unavailable')}
          actions={[
            {
              children: shared('retry'),
              variant: 'secondary',
              onClick: () => startRefresh(() => refresh()),
            },
          ]}
        >
          {shared('unavailableHelp')}
        </StatePanel>
      );
    if (observed.body === 'committee' && data?.committeeState === 'unavailable')
      return <p>{shared('committeeUnknown')}</p>;
    return (
      <>
        <p role="status" className="type-body-small text-text-secondary">
          {countLabel}
        </p>
        {data?.items.length ? (
          <ActionVotesTable
            actionId={actionId}
            body={observed.body}
            rows={data.items}
          />
        ) : (
          <StatePanel
            headingLevel={2}
            title={t('noMatch')}
            actions={
              filtered
                ? [
                    {
                      children: list('clear'),
                      variant: 'secondary',
                      onClick: clear,
                    },
                  ]
                : []
            }
          >
            {t('noMatchHelp')}
          </StatePanel>
        )}
        {data && data.meta.totalPages > 1 && (
          <Pagination
            page={observed.page}
            pageCount={data.meta.totalPages}
            pageSize={ACTION_VOTES_PAGE_SIZE}
            getHref={href}
            onPageChange={(page) => change({ page })}
            compactOnMobile
          />
        )}
      </>
    );
  };
  const panel = (
    <div className="gap-space-6 flex min-w-0 flex-col">
      <form
        className="gap-space-3 flex flex-wrap items-center"
        onSubmit={(event) => {
          event.preventDefault();
          change({ q: draft });
        }}
      >
        <div className="w-full min-w-0 md:max-w-96 md:flex-1">
          <SearchField
            label={t('search')}
            placeholder={t('search')}
            value={draft}
            maxLength={200}
            onValueChange={(value) => {
              setDraft(value);
              if (!composing.current) search(value);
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
              setDraft('');
              change({ q: '' });
            }}
          />
        </div>
        <SelectButton
          label={t('voteFilter')}
          showLabel
          value={state.vote ?? 'any'}
          onValueChange={(vote) =>
            change({ vote: actionVotes.find((value) => value === vote) })
          }
          options={[
            { value: 'any', label: list('any') },
            ...actionVotes.map((vote) => ({
              value: vote,
              label: shared(`vote.${vote}`),
            })),
          ]}
        />
        {(draft || state.vote) && (
          <Button variant="text" onClick={clear}>
            {list('clear')}
          </Button>
        )}
        <div className="w-full lg:ms-auto lg:w-auto">
          <SelectButton
            label={list('sortBy')}
            showLabel
            value={state.sort}
            options={actionVoteSorts.map((sort) => ({
              value: sort,
              label: t(`sort.${sort}`),
            }))}
            onValueChange={(sort) =>
              change({
                sort:
                  actionVoteSorts.find((value) => value === sort) ?? 'power',
              })
            }
          />
        </div>
      </form>
      <div aria-busy={busy} className="gap-space-4 flex min-w-0 flex-col">
        {renderResults()}
      </div>
    </div>
  );
  let bodyPanel = panel;
  if (options.length)
    bodyPanel = (
      <VotingBodySwitch
        bodies={options}
        value={state.body}
        onValueChange={(body) => change({ body })}
        renderPanel={() => panel}
      />
    );
  return (
    <div
      className="gap-space-6 pb-space-9 flex min-w-0 flex-col"
      data-action-votes
    >
      {!failed && freshness && (
        <div
          className="gap-space-2 flex flex-wrap items-center"
          data-action-source
        >
          <Badge
            mark="square"
            kind={network === 'preview' ? 'warning' : 'info'}
          >
            {list(network === 'preview' ? 'sourcePreview' : 'sourceMainnet')}
          </Badge>
          <span className="type-caption text-text-secondary">
            {freshness.epoch === null
              ? list('epochUnavailable')
              : list('epoch', { epoch: freshness.epoch })}
            {' · '}
            {list.rich('updated', {
              date: () => <DateValue value={freshness.updatedAt} hideEpoch />,
            })}
          </span>
          {freshness.stale && (
            <>
              <Badge kind="warning">{list('stale')}</Badge>
              <p className="type-body-small w-full">{t('staleHelp')}</p>
            </>
          )}
        </div>
      )}
      {!busy && !failed && empty ? (
        <StatePanel headingLevel={2} title={t('noVotes')}>
          {shared('noVotesHelp')}
        </StatePanel>
      ) : (
        <>
          {bodyPanel}
          <p className="type-caption text-text-secondary">{t('excluded')}</p>
        </>
      )}
    </div>
  );
}
