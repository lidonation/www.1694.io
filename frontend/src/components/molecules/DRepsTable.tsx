'use client';
import '../directory/directory-results.css';
import { DRepAvatar } from '@/components/dreps/DRepAvatar';
import { UnverifiedNameDetails } from '@/components/dreps/UnverifiedNameBadge';
import { LiveStakeObservation } from '@/components/formatting/LiveStakeObservation';
import { useDirectoryMatch } from '@/components/directory/DirectoryMatchProvider';
import { drepLinkPath } from '@/lib/profileTabs';
import { Money } from '@/components/formatting/Money';
import { TimeOfDay, DateValue } from '@/components/formatting/Values';

import { useRef, useState, useEffect, type ReactNode } from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/react/tooltip';
import { useTranslations, useNow, useFormatter, useLocale } from 'next-intl';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useWallet } from '@/context/globalContext';
import { useGetAdaHolderCurrentDelegationQuery } from '@/hooks/useGetAdaHolderCurrentDelegationQuery';
import { useGetSingleDRepQuery } from '@/hooks/useGetSingleDRepQuery';
import { matchesDirectoryDelegation } from '@/lib/directoryDelegation';
import { useGetMetricsQuery } from '@/hooks/useGetMetricsQuery';
import { votingPowerShare } from '@/lib/votingPowerShare';
import { useGetDRepsQuery } from '@/hooks/useGetDRepsQuery';
import { AutomatedVotingOptionDelegationId } from '@/models/enums';
import {
  formatPercentChange,
  isVotingOptionView,
  liveStakeChangePercent,
} from '@/lib/drepDisplay';
import {
  drepListName,
  drepRowPicture,
  shortenDRepId,
} from '@/lib/drepListIdentity';
import {
  directoryPageSize,
  directoryQuery,
  hasDirectorySearch,
  parseDirectoryState,
  type DirectoryState,
} from '@/lib/directory';
import {
  directoryProfileLink,
  takeDirectoryPosition,
  type DirectoryPosition,
} from '@/lib/directoryReturn';
import type { getDReps } from '@/services/requests/getDreps';
import { Link } from '@/navigation';
import { DirectoryResultCount } from '../atoms/DirectoryResultCount';
import { Badge, badgeClass } from '../ui/Badge';
import { Table, type TableColumn } from '../ui/Table';
import { Pagination } from '../ui/Pagination';
import { cx, focusRing, tooltipContent } from '../ui/classes';
import DirectoryDRepId from './DirectoryDRepId';
import { StableHandleSlot } from './StableHandleSlot';
import { HandleSearchResult } from '../directory/HandleSearchResult';
import { parseDisplayHandle } from '../ui/ADAHandleChip';
import { useVisibleAdaHandle } from '@/hooks/useVisibleAdaHandle';
import { DirectoryLoading } from '../directory/DirectoryLoading';
import { StatePanel } from '../ui/StatePanel';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { NetworkLabel } from '../ui/NetworkLabel';
import { BreadcrumbNotice } from '@/components/ui/BreadcrumbRow';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { isMetricsStale } from '@/lib/metricsFreshness';
import {
  hasUnavailableNames,
  type DirectoryMetadataStatus,
} from '@/lib/directoryStates';
import { directoryDiscoveryReset } from '@/lib/directory';

export type DirectoryDRep = {
  view: string;
  chainId?: string | null;
  type?: string;
  given_name?: string | null;
  metadataStatus?: DirectoryMetadataStatus;
  active?: boolean;
  retired?: boolean;
  voting_power?: number | string | null;
  live_stake?: number | string | null;
  live_stake_as_of?: string | null;
  delegation_vote_count?: number | string | null;
  governance_vote_count?: number | string | null;
  metadata?: { json_metadata?: { body?: { image?: { contentUrl?: string } } } };
};

type DRepsTableProps = {
  query?: string;
  page?: number;
  sort?: string;
  order?: string;
  onChainStatus?: string;
  campaignStatus?: string;
  includeRetired?: string;
  type?: string;
  initialData?: Awaited<ReturnType<typeof getDReps>>;
  serverUnavailable?: boolean;
  resultCountState?: DirectoryState;
};

export function isActive(latest_epoch_no: number, active_until: number) {
  if (typeof latest_epoch_no !== 'number' || typeof active_until !== 'number')
    return false;
  return active_until > latest_epoch_no;
}

const automatic = (drep: DirectoryDRep) =>
  drep.type === 'voting_option' || isVotingOptionView(drep.view);

function Avatar({ drep }: { drep: DirectoryDRep }) {
  const unavailable = drep.metadataStatus === 'unavailable';
  return (
    <DRepAvatar
      decorative
      name={drep.given_name}
      drepId={drep.view}
      contentUrl={drepRowPicture(drep)}
      kind={
        automatic(drep) ? 'automatic' : unavailable ? 'unavailable' : 'drep'
      }
    />
  );
}

function AdaFigure({ value }: { value: DirectoryDRep['voting_power'] }) {
  return <Money value={value} context="headline" />;
}

function StakeFigure({ drep }: { drep: DirectoryDRep }) {
  const locale = useLocale();
  const change = liveStakeChangePercent(drep.live_stake, drep.voting_power);
  return (
    <div>
      <AdaFigure value={drep.live_stake} />
      <LiveStakeObservation asOf={drep.live_stake_as_of} />
      {change !== null && (
        <div
          className={cx(
            'type-caption wide:hidden mt-space-1',
            change > 0 ? 'text-status-success' : 'text-status-danger',
          )}
        >
          {formatPercentChange(change, locale)}
        </div>
      )}
    </div>
  );
}

function DirectoryIdentity({
  drep,
  card,
  pageKey,
  optionName,
  status,
}: {
  drep: DirectoryDRep;
  card: boolean;
  pageKey: string;
  optionName?: string;
  status: ReactNode;
}) {
  const t = useTranslations('directory.list');
  const nameBlock = useRef<HTMLDivElement>(null);
  const option = optionName !== undefined;
  const unavailable = drep.metadataStatus === 'unavailable';
  const givenName = unavailable ? null : drepListName(drep.given_name);
  const lookup = !option && !unavailable;
  const { ref, result } = useVisibleAdaHandle(lookup ? drep.view : null, {
    pageKey,
  });
  const handle = parseDisplayHandle(result?.handle);
  const name =
    optionName ?? givenName ?? t(unavailable ? 'nameNotLoaded' : 'noName');
  const original = !option && Boolean(givenName);
  const titleClass = cx(
    'type-body-strong min-w-0',
    card ? 'line-clamp-2' : 'block truncate',
    !option && !givenName && 'text-text-secondary',
  );
  const linkProps = {
    href: drepLinkPath(drep.view),
    prefetch: false as const,
    ...directoryProfileLink(drep.view),
  };
  const unnamed = lookup && !givenName;
  const unverified =
    lookup && drep.metadataStatus === 'unverified' && Boolean(givenName);
  const title = unnamed ? (
    <span className="grid min-w-0 items-center">
      <Link
        {...linkProps}
        dir="auto"
        aria-label={handle ? `${t('openProfile')}: ${drep.view}` : undefined}
        className={cx(
          'rounded-small hover:underline',
          focusRing,
          handle
            ? 'rounded-pill absolute start-0 top-0 size-10'
            : cx(titleClass, 'col-start-1 row-start-1'),
        )}
      >
        {!handle && name}
      </Link>
      {handle && (
        <span
          aria-hidden="true"
          className={cx(titleClass, 'invisible col-start-1 row-start-1')}
        >
          {name}
        </span>
      )}
      <StableHandleSlot
        className={cx(
          'col-start-1 row-start-1',
          !handle && 'pointer-events-none',
        )}
        handle={handle}
        size="label"
      />
    </span>
  ) : (
    <span
      className={cx(
        'gap-space-2 flex min-w-0 items-center',
        unverified && 'flex-wrap',
      )}
    >
      <Link
        {...linkProps}
        dir="auto"
        lang={original ? '' : undefined}
        translate={original ? 'no' : undefined}
        className={cx(titleClass, 'rounded-small hover:underline', focusRing)}
      >
        {name}
      </Link>
      {unverified && (
        <UnverifiedNameDetails cardRef={nameBlock} handle={handle} />
      )}
      {lookup && !unverified && (
        <StableHandleSlot handle={handle} size="label" compact />
      )}
    </span>
  );
  return (
    <div ref={ref} className="gap-space-3 relative flex min-w-0 items-start">
      <Avatar drep={drep} />
      <div ref={nameBlock} className="min-w-0 flex-1">
        {card ? <h3>{title}</h3> : title}
        {option ? (
          <p className="type-caption text-text-secondary mt-space-1">
            {t('notPerson')}
          </p>
        ) : (
          <DirectoryDRepId id={drep.view} name={givenName} />
        )}
        <div className={cx('mt-space-1', !card && 'lg:hidden')}>{status}</div>
      </div>
    </div>
  );
}

export default function DRepsTable(props: DRepsTableProps) {
  const match = useDirectoryMatch();
  const matchText = useTranslations('directory.match');
  const locale = useLocale();
  const { metrics } = useGetMetricsQuery('directory');
  const {
    query,
    page,
    sort: publicSort = 'voting_power',
    order: publicOrder = 'desc',
    onChainStatus,
    campaignStatus,
    includeRetired,
    type,
    initialData,
    serverUnavailable = false,
    resultCountState,
  } = props;
  const t = useTranslations('directory.list');
  const now = useNow({ updateInterval: 60000 }).getTime();
  const format = useFormatter();
  const countValue = (value: DirectoryDRep['governance_vote_count']) =>
    value === null ||
    value === undefined ||
    value === '' ||
    !Number.isFinite(Number(value))
      ? '—'
      : format.number(Number(value));
  const searchParams = useSearchParams();
  const currentQuery = searchParams.toString();
  // The page the reader asked for, and the URL it was asked from. Any other
  // URL (the request landing, or a newer toolbar/sort write superseding it)
  // ends the wait, so the list can never stay on placeholders.
  const [pagePending, setPagePending] = useState<{
    page: number;
    from: string;
  } | null>(null);
  const pathname = usePathname();
  const router = useRouter();
  const listRef = useRef<HTMLDivElement>(null);
  // undefined until this visit has been checked, then the position to restore.
  const returning = useRef<DirectoryPosition | null>(undefined);
  const {
    DReps: publicPage,
    isDRepsLoading: publicLoading,
    isDRepsFetching: publicFetching,
    isError: publicError,
    refetchDReps,
  } = useGetDRepsQuery(
    query,
    page,
    publicSort,
    publicOrder,
    onChainStatus,
    campaignStatus,
    includeRetired,
    type,
    initialData,
  );
  const ranked = match?.ranked;
  const DReps = ranked?.data ?? publicPage;
  const sort = ranked ? 'match' : publicSort;
  const order = ranked?.order ?? publicOrder;
  const isDRepsLoading = !ranked && publicLoading;
  const isDRepsFetching = !ranked && publicFetching;
  const isError = !ranked && publicError;
  const waitingForPage = pagePending?.from === currentQuery;
  const loadingPage = waitingForPage ? pagePending.page : (page ?? 1);
  const busy = isDRepsLoading;
  const rows: DirectoryDRep[] = DReps?.data ?? [];
  // Standalone figures can refresh before the list at an epoch boundary.
  const shareTotal =
    typeof DReps?.epoch === 'number' &&
    typeof metrics?.epoch === 'number' &&
    DReps.epoch !== metrics.epoch
      ? undefined
      : metrics?.votingPower?.total;
  const stale = !!DReps && (isError || isMetricsStale(DReps, now));
  const updatedAt = DReps?.updatedAt ? Date.parse(DReps.updatedAt) : NaN;
  const clearFilters = () => {
    const next = directoryQuery(currentQuery, directoryDiscoveryReset());
    router.replace(`${pathname}?${next}`, { scroll: false });
  };
  const { wallet } = useWallet();
  const stakeKey = wallet.isConnected
    ? wallet.stakeKey || undefined
    : undefined;
  const {
    currentDelegation,
    isCurrentDelegationLoading,
    isCurrentDelegationError,
  } = useGetAdaHolderCurrentDelegationQuery(stakeKey);
  const delegation =
    stakeKey && !isCurrentDelegationLoading && !isCurrentDelegationError
      ? currentDelegation
      : null;
  const marked = rows.find((row) =>
    matchesDirectoryDelegation(delegation, row),
  );
  const offPageId =
    !isDRepsLoading && !isError && !marked ? delegation?.drep_view : undefined;
  const { dRep: offPageDRep } = useGetSingleDRepQuery(
    offPageId && !isVotingOptionView(offPageId) ? offPageId : undefined,
  );
  function automaticName(id: string) {
    if (id === AutomatedVotingOptionDelegationId.abstain) return t('abstain');
    if (id === AutomatedVotingOptionDelegationId.no_confidence)
      return t('noConfidence');
    return t('automatic');
  }
  function offPageName(id: string) {
    if (isVotingOptionView(id)) return automaticName(id);
    return drepListName(offPageDRep?.drep_name) || shortenDRepId(id);
  }
  function rowClassName(drep: DirectoryDRep) {
    if (automatic(drep)) return 'bg-accent/10 border-s-4 border-s-accent';
    if (drep === marked)
      return 'bg-action-primary/10 border-s-4 border-s-action-primary';
    return 'bg-surface-raised';
  }
  const countState =
    resultCountState ?? parseDirectoryState(Object.fromEntries(searchParams));

  // Settle during render (no effect-driven state): once the URL has moved on
  // and the list is no longer loading, the wait ends. Focus moves to the
  // result count only when the requested page (or its error) arrived.
  const [focusRequest, setFocusRequest] = useState(0);
  if (pagePending && !waitingForPage && !isDRepsLoading) {
    setPagePending(null);
    if (DReps?.currentPage === pagePending.page || isError)
      setFocusRequest((request) => request + 1);
  }
  useEffect(() => {
    if (!focusRequest) return;
    const count = listRef.current?.querySelector<HTMLElement>(
      '#directory-result-count',
    );
    count?.focus({ preventScroll: true });
    listRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [focusRequest]);

  // Back from a profile: the rows are rendered by now, so the page is tall
  // enough to scroll and the opened row's link exists to take focus.
  useEffect(() => {
    if (returning.current === undefined)
      returning.current = takeDirectoryPosition();
    if (!returning.current || isDRepsLoading) return;
    const { drepId, scrollY } = returning.current;
    returning.current = null;
    window.scrollTo({ top: scrollY, behavior: 'instant' });
    // The table and the cards both hold the link; one is hidden by width.
    const links = Array.from(
      listRef.current?.querySelectorAll<HTMLElement>('a[data-drep-link]') ?? [],
    ).filter((link) => link.dataset.drepLink === drepId);
    (links.find((link) => link.getClientRects().length > 0) ?? links[0])?.focus(
      { preventScroll: true },
    );
  }, [isDRepsLoading]);

  function status(drep: DirectoryDRep) {
    return (
      <div className="gap-space-1 flex flex-wrap">
        {drep === marked && (
          <span
            className={cx(
              badgeClass,
              'bg-action-primary text-action-on-primary wrap-anywhere',
            )}
          >
            {t('yourDRep')}
          </span>
        )}
        {automatic(drep) ? (
          <Badge kind="info">{t('automatic')}</Badge>
        ) : (
          <>
            <Badge kind={drep.active && !drep.retired ? 'success' : 'neutral'}>
              {t(drep.active && !drep.retired ? 'active' : 'inactive')}
            </Badge>
            {drep.retired && includeRetired === 'true' && (
              <Badge kind="danger">{t('retired')}</Badge>
            )}
            {drep.type === 'scripted' && (
              <Badge kind="info">{t('scripted')}</Badge>
            )}
          </>
        )}
      </div>
    );
  }

  const lookupPageKey = `${page ?? 1}:${currentQuery}:${sort}:${order}`;
  const identity = (drep: DirectoryDRep, card = false) => (
    <DirectoryIdentity
      drep={drep}
      card={card}
      pageKey={lookupPageKey}
      optionName={automatic(drep) ? automaticName(drep.view) : undefined}
      status={status(drep)}
    />
  );

  const votes = (drep: DirectoryDRep) =>
    automatic(drep) ? '—' : countValue(drep.governance_vote_count);
  const numeric = (
    key: string,
    header: string,
    cell: (drep: DirectoryDRep) => ReactNode,
    className?: string,
  ): TableColumn<DirectoryDRep> => ({
    key,
    header,
    cell,
    mono: true,
    align: 'end',
    sortable: key === 'live_stake' || hasDirectorySearch(query),
    sortFromDesktop: true,
    className,
  });
  // Cards show identity and status above, then every figure column.
  const isFigure = (column: TableColumn<DirectoryDRep>) =>
    Boolean(column.mono) && !['share', 'change'].includes(column.key);
  const matchById = new Map(
    match?.data?.data.map((row) => [row.view, row.match]),
  );
  const matchFigure = (drep: DirectoryDRep, card = false) => {
    if (automatic(drep)) return '—';
    if (match?.loading)
      return (
        <span
          aria-hidden="true"
          className="bg-surface-inset rounded-small inline-block h-4 w-12"
        />
      );
    const score = matchById.get(drep.view);
    if (!score) return '—';
    const shared = format.number(score.sharedActions);
    if (score.percentage === null) return matchText('tooFew', { shared });
    const percent = format.number(score.percentage / 100, {
      style: 'percent',
      maximumFractionDigits: 0,
    });
    const matched = format.number(score.matchedActions);
    return (
      <span
        className={
          card
            ? 'gap-x-space-2 inline-flex flex-wrap justify-end'
            : 'flex flex-col'
        }
      >
        <span className="sr-only">
          {matchText('accessibleScore', { percent, matched, shared })}
        </span>
        <span aria-hidden="true" className={card ? 'order-2' : undefined}>
          {percent}
        </span>
        <span aria-hidden="true" className="type-caption text-text-secondary">
          {matchText('count', { matched, shared })}
        </span>
      </span>
    );
  };
  const columns: TableColumn<DirectoryDRep>[] = [
    {
      key: 'drep',
      header: t('drep'),
      cell: (drep) => identity(drep),
      className: match?.showColumn
        ? 'w-[38%] lg:w-[24%] wide:w-[25%]'
        : 'w-[55%] lg:w-[34%] wide:w-[484px]',
    },
    {
      key: 'status',
      header: t('status'),
      cell: status,
      className: 'hidden lg:table-cell lg:w-[14%] wide:w-[9%]',
    },
    numeric(
      'voting_power',
      t('power'),
      (drep) => <AdaFigure value={drep.voting_power} />,
      'w-[25%] lg:w-[15%] wide:w-[11%]',
    ),
    {
      key: 'share',
      header: t('share'),
      mono: true,
      align: 'end',
      className: 'hidden wide:table-cell wide:w-[10%]',
      cell: (drep) =>
        votingPowerShare(drep.voting_power, shareTotal, locale, 'directory'),
    },
    numeric(
      'live_stake',
      t('stake'),
      (drep) => <StakeFigure drep={drep} />,
      'hidden lg:table-cell lg:w-[15%] wide:w-[11%]',
    ),
    {
      key: 'change',
      header: t('change'),
      mono: true,
      align: 'end',
      className: 'hidden wide:table-cell wide:w-[8%]',
      cell: (drep) => {
        const change = liveStakeChangePercent(
          drep.live_stake,
          drep.voting_power,
        );
        return change === null ? '—' : formatPercentChange(change, locale);
      },
    },
    numeric(
      'delegators',
      t('delegators'),
      (drep) => countValue(drep.delegation_vote_count),
      'w-[20%] lg:w-[12%] wide:w-[9%]',
    ),
    numeric(
      'votes',
      t('votes'),
      votes,
      match?.showColumn
        ? 'w-[14%] lg:w-[10%] wide:w-[8%]'
        : 'hidden lg:table-cell lg:w-[10%] wide:w-[8%]',
    ),
  ];
  if (match?.showColumn) {
    columns.push({
      ...numeric(
        'match',
        matchText('label'),
        (drep) => matchFigure(drep),
        'min-w-[7rem]',
      ),
      sortable: match.canSort && hasDirectorySearch(query),
    });
  }
  const tooFewOnPage =
    !!match?.data &&
    rows.some((row) => matchById.get(row.view)?.percentage === null) &&
    rows.every(
      (row) => automatic(row) || matchById.get(row.view)?.percentage === null,
    );

  function sortBy(key: string) {
    const next = directoryQuery(currentQuery, {
      sort: key,
      order: sort === key && order === 'desc' ? 'asc' : 'desc',
    });
    router.replace(`${pathname}?${next}`, { scroll: false });
  }

  function renderResults() {
    if ((isError && !rows.length) || (serverUnavailable && !DReps))
      return (
        <div role="alert">
          <StatePanel
            title={t('couldNotLoad')}
            actions={[
              {
                children: t(isDRepsFetching ? 'checking' : 'tryAgain'),
                onClick: () => void refetchDReps(),
                disabled: isDRepsFetching,
              },
            ]}
          >
            <p>{t('keptFilters')}</p>
          </StatePanel>
        </div>
      );
    if (rows.length)
      return (
        <Table
          caption={t('caption')}
          columns={columns}
          rows={rows}
          density="compact"
          fullHeight
          getRowKey={(drep) => drep.view}
          getRowTestId={(drep) => `drep-id-${drep.view}`}
          getRowClassName={rowClassName}
          sort={{
            key: sort,
            direction: order === 'asc' ? 'ascending' : 'descending',
          }}
          onSortChange={sortBy}
          renderCard={(drep) => (
            <>
              {identity(drep, true)}
              <dl className="mt-space-4 gap-x-space-3 gap-y-space-2 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                {columns.filter(isFigure).map((column) => (
                  <div key={column.key} className="contents">
                    <dt className="type-caption-strong text-text-secondary">
                      {column.header}
                    </dt>
                    <dd className="type-body-small min-w-0 text-end font-mono">
                      {column.key === 'match'
                        ? matchFigure(drep, true)
                        : column.cell(drep)}
                    </dd>
                  </div>
                ))}
              </dl>
            </>
          )}
        />
      );
    return (
      <StatePanel
        title={t('noMatches')}
        actions={[{ children: t('clearFilters'), onClick: clearFilters }]}
      >
        <p>
          {countState.query
            ? t('noMatchesQuery', { query: countState.query })
            : t('noMatchesDescription')}
        </p>
      </StatePanel>
    );
  }

  if (busy && !(isError || serverUnavailable)) {
    return (
      <div ref={listRef} className="dreps-table-wrapper min-w-0 scroll-mt-24">
        <DirectoryLoading page={loadingPage} />
      </div>
    );
  }
  return (
    <div ref={listRef} className="dreps-table-wrapper min-w-0 scroll-mt-24">
      <div className={resultCountState ? undefined : 'sr-only'}>
        <DirectoryResultCount
          state={countState}
          totalItems={busy ? undefined : DReps?.totalItems}
          unavailable={(isError || serverUnavailable) && !DReps}
        />
      </div>
      {!busy && rows.length > 0 && (
        <>
          <BreadcrumbNotice>
            <div className="type-caption text-text-secondary gap-space-2 flex flex-wrap items-center">
              <span>{t('source')}</span>
              <NetworkLabel network={CONFIGURED_NETWORK} />
              {stale && <Badge kind="warning">{t('stale')}</Badge>}
              {Number.isFinite(updatedAt) && updatedAt <= now ? (
                <>
                  <DateValue value={DReps.updatedAt} epoch={DReps.epoch} /> ·{' '}
                  <TimeOfDay value={DReps.updatedAt} />
                </>
              ) : (
                <span>
                  {Number.isInteger(DReps?.epoch) && DReps.epoch >= 0
                    ? t('epoch', { epoch: DReps.epoch })
                    : t('unknownEpoch')}{' '}
                  · {t('unknownUpdate')}
                </span>
              )}
            </div>
          </BreadcrumbNotice>
          <div className="mb-space-4 gap-space-3 flex min-w-0 flex-col empty:hidden">
            {stale && (
              <div
                role="status"
                className="gap-space-3 flex flex-wrap items-center"
              >
                <p className="type-body-small text-text-secondary">
                  {t(isError ? 'refreshFailed' : 'staleDescription')}
                </p>
                <Button
                  variant="secondary"
                  disabled={isDRepsFetching}
                  onClick={() => void refetchDReps()}
                >
                  {t(isDRepsFetching ? 'checking' : 'checkAgain')}
                </Button>
              </div>
            )}
            {hasUnavailableNames(rows) && (
              <Alert kind="warning" title={t('namesUnavailable')}>
                {t(
                  stale
                    ? 'namesUnavailableStaleDescription'
                    : 'namesUnavailableDescription',
                )}
              </Alert>
            )}
          </div>
        </>
      )}
      {hasDirectorySearch(query) && (
        <div className="mb-space-4 min-w-0 empty:hidden">
          <HandleSearchResult query={query ?? ''} />
        </div>
      )}
      {offPageId && (
        <div className="bg-action-primary/10 border-action-primary rounded-medium mb-space-4 p-space-4 min-w-0 border-s-4">
          <p
            className="type-body-strong text-text-primary wrap-anywhere"
            dir="auto"
          >
            {t.rich('delegatesTo', {
              name: offPageName(offPageId),
              source: (chunks) =>
                isVotingOptionView(offPageId) ? (
                  chunks
                ) : (
                  <span lang="" translate="no" dir="auto">
                    {chunks}
                  </span>
                ),
            })}
          </p>
          <p className="type-body-small text-text-secondary mt-space-1">
            {t('notOnPage')}
          </p>
          <Link
            href={drepLinkPath(offPageId)}
            prefetch={false}
            {...directoryProfileLink(offPageId)}
            className={cx(
              'type-body-small text-action-primary rounded-small mt-space-2 inline-block underline',
              focusRing,
            )}
          >
            {t('openProfile')}
          </Link>
        </div>
      )}
      {match?.prompt && (
        <p className="type-body-small text-text-secondary mb-space-3">
          {matchText(match.prompt)}
        </p>
      )}
      {match?.loading && (
        <p className="sr-only" role="status">
          {matchText('loading')}
        </p>
      )}
      {match?.failed && (
        <div className="mb-space-3">
          <Alert kind="warning" title={matchText('failed')}>
            {null}
          </Alert>
          <div className="mt-space-2">
            <Button variant="secondary" onClick={match.retry}>
              {t('tryAgain')}
            </Button>
          </div>
        </div>
      )}
      {tooFewOnPage && (
        <p className="type-body-small text-text-secondary mb-space-3">
          {matchText('noScores')}
        </p>
      )}
      {waitingForPage && !busy && (
        <p role="status" className="sr-only">
          {t('loadingPage', { page: loadingPage })}
        </p>
      )}
      <div
        className="directory-results-reveal"
        aria-busy={waitingForPage || undefined}
      >
        {renderResults()}
      </div>
      {!busy && rows.length > 0 && (
        <div className="mt-space-5">
          <Pagination
            page={DReps.currentPage}
            pageCount={DReps.totalPages}
            pageSize={directoryPageSize}
            compactOnMobile
            onPageChange={(next) => {
              if (waitingForPage) return;
              const params = new URLSearchParams(currentQuery);
              params.set('page', String(next));
              setPagePending({ page: next, from: currentQuery });
              router.replace(`${pathname}?${params}`, { scroll: false });
            }}
          />
        </div>
      )}
    </div>
  );
}
