'use client';

import { useRef, useState, useEffect, type ReactNode } from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/react/tooltip';
import Image from 'next/image';
import { Skeleton } from '@mui/material';
import { useTranslations } from 'next-intl';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useWallet } from '@/context/globalContext';
import { useGetAdaHolderCurrentDelegationQuery } from '@/hooks/useGetAdaHolderCurrentDelegationQuery';
import { useGetSingleDRepQuery } from '@/hooks/useGetSingleDRepQuery';
import { matchesDirectoryDelegation } from '@/lib/directoryDelegation';
import { useGetDRepsQuery } from '@/hooks/useGetDRepsQuery';
import { AutomatedVotingOptionDelegationId } from '@/models/enums';
import { formatAsCurrency, shortNumber } from '@/lib';
import {
  formatPercentChange,
  isVotingOptionView,
  liveStakeChangePercent,
  votingOptionLabel,
} from '@/lib/drepDisplay';
import {
  drepInitials,
  drepListName,
  drepMediaUrl,
  shortenDRepId,
} from '@/lib/drepListIdentity';
import {
  directoryPageSize,
  directoryQuery,
  parseDirectoryState,
  type DirectoryState,
} from '@/lib/directory';
import type { getDReps } from '@/services/requests/getDreps';
import { Link } from '@/navigation';
import { DirectoryResultCount } from '../atoms/DirectoryResultCount';
import { Badge, badgeClass } from '../ui/Badge';
import { Table, type TableColumn } from '../ui/Table';
import { Pagination } from '../ui/Pagination';
import { cx, focusRing, tooltipContent } from '../ui/classes';
import DirectoryDRepId from './DirectoryDRepId';
import RecordsNotFound from '../atoms/RecordsNotFound';

export type DirectoryDRep = {
  view: string;
  chainId?: string | null;
  type?: string;
  given_name?: string | null;
  active?: boolean;
  retired?: boolean;
  voting_power?: number | string | null;
  live_stake?: number | string | null;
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
  const src = drepMediaUrl(
    drep.metadata?.json_metadata?.body?.image?.contentUrl,
  );
  // Keyed by URL, so a different image gets a fresh chance after a refresh.
  const [failedSrc, setFailedSrc] = useState<string>();

  return (
    <span
      aria-hidden="true"
      className={cx(
        'type-body-strong relative inline-flex size-10 shrink-0 items-center justify-center overflow-hidden',
        automatic(drep)
          ? 'border-accent text-accent-text rounded-small border-2'
          : 'bg-surface-sunken rounded-full',
      )}
    >
      {automatic(drep) ? (
        '◇'
      ) : (
        <>
          {drepInitials(drep.given_name)}
          {src && failedSrc !== src && (
            <Image
              unoptimized
              src={src}
              alt=""
              width={40}
              height={40}
              className="absolute inset-0 size-10 rounded-full object-cover"
              onError={() => setFailedSrc(src)}
            />
          )}
        </>
      )}
    </span>
  );
}

function AdaFigure({ value }: { value: DirectoryDRep['voting_power'] }) {
  if (
    value === null ||
    value === undefined ||
    value === '' ||
    !Number.isFinite(Number(value))
  )
    return <>—</>;
  const exact = `₳ ${formatAsCurrency(value)}`;
  return (
    <Tooltip type="description">
      <TooltipTrigger
        render={<span role="img" aria-label={exact} tabIndex={0} />}
        className={cx(
          'rounded-small inline-block max-w-full whitespace-nowrap',
          focusRing,
        )}
      >
        <span aria-hidden="true">₳ {shortNumber(Number(value), 2)}</span>
      </TooltipTrigger>
      <TooltipContent className={tooltipContent}>{exact}</TooltipContent>
    </Tooltip>
  );
}

function StakeFigure({ drep }: { drep: DirectoryDRep }) {
  const change = liveStakeChangePercent(drep.live_stake, drep.voting_power);
  return (
    <div>
      <AdaFigure value={drep.live_stake} />
      {change !== null && (
        <div
          className={cx(
            'type-caption mt-1',
            change > 0 ? 'text-status-success' : 'text-status-danger',
          )}
        >
          {formatPercentChange(change)}
        </div>
      )}
    </div>
  );
}

export default function DRepsTable(props: DRepsTableProps) {
  const {
    query,
    page,
    sort = 'voting_power',
    order = 'desc',
    onChainStatus,
    campaignStatus,
    includeRetired,
    type,
    initialData,
    serverUnavailable = false,
    resultCountState,
  } = props;
  const t = useTranslations('directory.list');
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const listRef = useRef<HTMLDivElement>(null);
  const pendingPage = useRef<number | null>(null);
  const { DReps, isDRepsLoading, isError } = useGetDRepsQuery(
    query,
    page,
    sort,
    order,
    onChainStatus,
    campaignStatus,
    includeRetired,
    type,
    initialData,
  );
  const rows: DirectoryDRep[] = DReps?.data ?? [];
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
  function offPageName(id: string) {
    if (id === AutomatedVotingOptionDelegationId.abstain) return t('abstain');
    if (id === AutomatedVotingOptionDelegationId.no_confidence)
      return t('noConfidence');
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

  useEffect(() => {
    if (pendingPage.current === null || isDRepsLoading) return;
    if (DReps?.currentPage !== pendingPage.current && !isError) return;
    pendingPage.current = null;
    const count = listRef.current?.querySelector<HTMLElement>(
      '#directory-result-count',
    );
    count?.focus({ preventScroll: true });
    listRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [DReps?.currentPage, isDRepsLoading, isError]);

  function status(drep: DirectoryDRep) {
    return (
      <div className="flex flex-wrap gap-1">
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

  function identity(drep: DirectoryDRep, card = false) {
    const option = automatic(drep);
    const givenName = drepListName(drep.given_name);
    const name = option
      ? votingOptionLabel(drep.view) || t('automatic')
      : givenName || t('noName');
    const nameLink = (
      <Link
        href={`/dreps/${drep.view}`}
        prefetch={false}
        dir="auto"
        className={cx(
          'type-body-strong rounded-small min-w-0 hover:underline',
          card ? 'line-clamp-2' : 'block truncate',
          !option && !givenName && 'text-text-secondary',
          focusRing,
        )}
      >
        {name}
      </Link>
    );
    return (
      <div className="flex min-w-0 items-start gap-3">
        <Avatar drep={drep} />
        <div className="min-w-0 flex-1">
          {card ? <h3>{nameLink}</h3> : nameLink}
          {option ? (
            <p className="type-caption text-text-secondary mt-1">
              {t('notPerson')}
            </p>
          ) : (
            <DirectoryDRepId id={drep.view} name={givenName} />
          )}
          <div className={cx('mt-1', !card && 'lg:hidden')}>{status(drep)}</div>
        </div>
      </div>
    );
  }

  const votes = (drep: DirectoryDRep) =>
    automatic(drep) ? '—' : formatAsCurrency(drep.governance_vote_count, '—');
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
    sortable: true,
    sortFromDesktop: true,
    className,
  });
  // Cards show identity and status above, then every figure column.
  const isFigure = (column: TableColumn<DirectoryDRep>) => Boolean(column.mono);
  const columns: TableColumn<DirectoryDRep>[] = [
    {
      key: 'drep',
      header: t('drep'),
      cell: (drep) => identity(drep),
      className: 'w-[55%] lg:w-[34%]',
    },
    {
      key: 'status',
      header: t('status'),
      cell: status,
      className: 'hidden lg:table-cell lg:w-[14%]',
    },
    numeric(
      'voting_power',
      t('power'),
      (drep) => <AdaFigure value={drep.voting_power} />,
      'w-[25%] lg:w-[15%]',
    ),
    numeric(
      'live_stake',
      t('stake'),
      (drep) => <StakeFigure drep={drep} />,
      'hidden lg:table-cell lg:w-[15%]',
    ),
    numeric(
      'delegators',
      t('delegators'),
      (drep) => formatAsCurrency(drep.delegation_vote_count, '—'),
      'w-[20%] lg:w-[12%]',
    ),
    numeric('votes', t('votes'), votes, 'hidden lg:table-cell lg:w-[10%]'),
  ];

  function sortBy(key: string) {
    const next = directoryQuery(searchParams.toString(), {
      sort: key,
      order: sort === key && order === 'desc' ? 'asc' : 'desc',
    });
    router.replace(`${pathname}?${next}`, { scroll: false });
  }

  function renderResults() {
    if (isDRepsLoading)
      return (
        <div aria-label={t('loading')}>
          {Array.from({ length: directoryPageSize }, (_, index) => (
            <Skeleton height={45} key={index} />
          ))}
        </div>
      );
    if (rows.length)
      return (
        <Table
          caption={t('caption')}
          columns={columns}
          rows={rows}
          density="compact"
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
              <dl className="mt-4 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-3 gap-y-2">
                {columns.filter(isFigure).map((column) => (
                  <div key={column.key} className="contents">
                    <dt className="type-caption-strong text-text-secondary">
                      {column.header}
                    </dt>
                    <dd className="type-body-small min-w-0 text-end font-mono">
                      {column.cell(drep)}
                    </dd>
                  </div>
                ))}
              </dl>
            </>
          )}
        />
      );
    if (isError)
      return (
        <div
          role="alert"
          className="border-status-danger bg-status-danger-bg text-status-danger rounded-medium border-s-4 p-4"
        >
          <p className="type-body-strong">Oops!!!</p>
          <p>
            An error occurred while fetching the data. Please refresh the page
            or try again later
          </p>
        </div>
      );
    return <RecordsNotFound message="No DReps to show for now..." />;
  }

  return (
    <div ref={listRef} className="dreps-table-wrapper min-w-0 scroll-mt-24">
      <div className={resultCountState ? undefined : 'sr-only'}>
        <DirectoryResultCount
          state={countState}
          totalItems={DReps?.totalItems}
          unavailable={isError || (serverUnavailable && !DReps)}
        />
      </div>
      {offPageId && (
        <div className="bg-action-primary/10 border-action-primary rounded-medium mb-4 min-w-0 border-s-4 p-4">
          <p
            className="type-body-strong text-text-primary wrap-anywhere"
            dir="auto"
          >
            {t('delegatesTo', { name: offPageName(offPageId) })}
          </p>
          <p className="type-body-small text-text-secondary mt-1">
            {t('notOnPage')}
          </p>
          <Link
            href={`/dreps/${offPageId}`}
            prefetch={false}
            className={cx(
              'type-body-small text-action-primary rounded-small mt-2 inline-block underline',
              focusRing,
            )}
          >
            {t('openProfile')}
          </Link>
        </div>
      )}
      {renderResults()}
      {!isDRepsLoading && rows.length > 0 && (
        <div className="mt-6">
          <Pagination
            page={DReps.currentPage}
            pageCount={DReps.totalPages}
            pageSize={directoryPageSize}
            compactOnMobile
            onPageChange={(next) => {
              const params = new URLSearchParams(searchParams.toString());
              params.set('page', String(next));
              pendingPage.current = next;
              router.replace(`${pathname}?${params}`, { scroll: false });
            }}
          />
        </div>
      )}
    </div>
  );
}
