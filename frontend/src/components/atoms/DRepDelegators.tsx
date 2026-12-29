'use client';
import { Money } from '@/components/formatting/Money';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useFormatter, useTranslations, useLocale } from 'next-intl';
import { useRef, useState } from 'react';
import { useGetSingleDRepQuery } from '@/hooks/useGetSingleDRepQuery';
import { votingPowerShare } from '@/lib/votingPowerShare';
import { useGetDRepDelegatorsQuery } from '@/hooks/useGetDRepDelegators';
import {
  delegationDuration,
  delegatorsQuery,
  isEpoch,
  readDelegatorsOrder,
  type DelegatorOrder,
} from '@/lib/delegators';
import type { Delegator } from '../../../types/api';
import DirectoryDRepId from '../molecules/DirectoryDRepId';
import { StableHandleSlot } from '../molecules/StableHandleSlot';
import { parseDisplayHandle } from '../ui/ADAHandleChip';
import { useVisibleAdaHandle } from '@/hooks/useVisibleAdaHandle';
import { Table, type TableColumn } from '../ui/Table';
import { Button } from '../ui/Button';
import { Pagination } from '../ui/Pagination';
import { SelectButton } from '../ui/SelectButton';
import { Link } from '../ui/Link';
import { StatePanel } from '../ui/StatePanel';
import { Skeleton } from '../ui/LoadingPlaceholder';

function DelegatorIdentity({
  address,
  pageKey,
}: {
  address: string;
  pageKey: string;
}) {
  const { ref, result } = useVisibleAdaHandle(address, { pageKey });
  return (
    <div ref={ref} className="@container min-w-0">
      <div className="@min-[22rem]:gap-space-2 flex min-w-0 flex-col items-start @min-[22rem]:flex-row @min-[22rem]:items-center">
        <StableHandleSlot
          handle={parseDisplayHandle(result?.handle)}
          className="w-auto max-w-36 empty:hidden"
        />
        <DirectoryDRepId id={address} kind="stake" />
      </div>
    </div>
  );
}

export default function DRepDelegators({ voterId }: { voterId: string }) {
  const params = useSearchParams();
  const order = readDelegatorsOrder(new URLSearchParams(params.toString()));
  return (
    <DelegatorsList
      key={`${voterId}:${order}`}
      voterId={voterId}
      order={order}
    />
  );
}

function DelegatorsList({
  voterId,
  order,
}: {
  voterId: string;
  order: DelegatorOrder;
}) {
  const t = useTranslations('delegators');
  const locale = useLocale();
  const { dRep } = useGetSingleDRepQuery(voterId);
  const votingPower = dRep?.voting_power;
  const format = useFormatter();
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const delegators = useGetDRepDelegatorsQuery(voterId, order);
  const { pages } = delegators;
  const [selectedPage, setSelectedPage] = useState(1);
  const navigationId = useRef(0);
  const page = Math.min(selectedPage, Math.max(1, pages.length));
  const visiblePage = pages[page - 1];
  const rows = visiblePage?.data ?? [];
  const firstLoad = delegators.isLoading && pages.length === 0;
  const lastLoadedPage = page === pages.length;
  const hasPagination = pages.length > 1 || delegators.hasNextPage;
  const canFetchNext =
    delegators.hasNextPage && !delegators.isFetching && !delegators.isPaused;
  const reachablePageCount =
    pages.length + Number(canFetchNext && !delegators.isNextPageError);

  const changePage = async (nextPage: number) => {
    if (nextPage <= pages.length) {
      navigationId.current += 1;
      setSelectedPage(nextPage);
    } else if (canFetchNext) {
      const id = ++navigationId.current;
      const result = await delegators.fetchNextPage({ cancelRefetch: false });
      if (
        id === navigationId.current &&
        !result.isError &&
        result.data?.pages[nextPage - 1]
      ) {
        setSelectedPage(nextPage);
      }
    }
  };

  const navigate = (next: DelegatorOrder) =>
    router.push(
      `${pathname}?${delegatorsQuery(new URLSearchParams(params.toString()), next)}`,
      { scroll: false },
    );
  const unavailable = t('unavailable');
  const duration = (row: Delegator) => {
    const epochs = delegationDuration(
      visiblePage?.currentEpoch,
      row.delegationEpoch,
    );
    return epochs === null ? unavailable : t('epochs', { count: epochs });
  };
  const epoch = (row: Delegator) =>
    isEpoch(row.delegationEpoch)
      ? t('epoch', { epoch: format.number(row.delegationEpoch) })
      : unavailable;
  const amount = (row: Delegator) => <Money value={row.votingPower} />;
  const identity = (row: Delegator) => (
    <DelegatorIdentity
      address={row.stakeAddress}
      pageKey={`${voterId}:${order}:${page}`}
    />
  );
  const voterLink = (row: Delegator) => (
    <Link href={`/voters/${encodeURIComponent(row.stakeAddress)}`}>
      {t('voterPage')}
    </Link>
  );
  const columns: TableColumn<Delegator>[] = [
    {
      key: 'address',
      header: t('address'),
      cell: identity,
      mono: true,
      className: 'w-[35%] lg:w-[30%] wide:w-[28%]',
    },
    {
      key: 'power',
      header: t('amount'),
      align: 'end',
      mono: true,
      cell: amount,
      className: 'w-[22%] lg:w-[20%] wide:w-[15%]',
    },
    {
      key: 'share',
      header: t('share'),
      mono: true,
      align: 'end',
      className: 'hidden wide:table-cell wide:w-[15%]',
      cell: (row) =>
        votingPowerShare(row.votingPower, votingPower, locale, 'delegator'),
    },
    {
      key: 'epoch',
      header: t('since'),
      sortable: true,
      cell: (row) => (
        <span>
          {epoch(row)} · <span>{duration(row)}</span>
        </span>
      ),
      className: 'w-[27%] lg:w-[37%] wide:w-[17%]',
    },
    {
      key: 'epoch-number',
      header: t('epochHeading'),
      className: 'hidden wide:table-cell wide:w-[15%]',
      cell: (row) => (
        <span>
          {isEpoch(row.delegationEpoch)
            ? format.number(row.delegationEpoch)
            : unavailable}{' '}
          · {duration(row)}
        </span>
      ),
    },
    {
      key: 'voter',
      header: t('profile'),
      cell: voterLink,
      className: 'w-[16%] lg:w-[13%] wide:w-[10%]',
    },
  ];
  const firstPageFailed = delegators.isError && !delegators.isNextPageError;
  let countText = t('loaded', { count: rows.length });
  if (firstLoad || (firstPageFailed && delegators.isFetching))
    countText = t('loading');
  else if (firstPageFailed) countText = t('countUnavailable');

  const renderPagingError = () => {
    if (!lastLoadedPage) return null;
    if (delegators.isStaleCursor)
      return (
        <div className="gap-space-3 flex flex-wrap items-center">
          <p role="status" className="type-body-small">
            {t('staleCursor')}
          </p>
          <Button
            variant="secondary"
            onClick={() => {
              navigationId.current += 1;
              setSelectedPage(1);
              void delegators.restart();
            }}
          >
            {t('restart')}
          </Button>
        </div>
      );
    if (delegators.isNextPageError)
      return (
        <div className="gap-space-3 flex flex-wrap items-center">
          <p role="status" className="type-body-small">
            {t('nextFailed')}
          </p>
          <Button
            variant="secondary"
            disabled={!canFetchNext}
            onClick={() => void changePage(page + 1)}
          >
            {t('retry')}
          </Button>
        </div>
      );
    return null;
  };

  const renderResults = () => {
    if (firstPageFailed)
      return (
        <StatePanel
          title={t('errorTitle')}
          actions={[
            {
              children: t('retry'),
              variant: 'secondary',
              // Join an in-flight retry instead of cancelling and restarting it.
              onClick: () => void delegators.refetch({ cancelRefetch: false }),
            },
          ]}
        >
          {t('errorBody')}
        </StatePanel>
      );
    if (firstLoad)
      return (
        <div
          aria-busy="true"
          aria-label={t('loading')}
          className="gap-space-3 flex flex-col"
        >
          {Array.from({ length: 8 }, (_, index) => (
            <Skeleton key={index} className="h-28 w-full md:h-14" />
          ))}
        </div>
      );
    if (!rows.length && !hasPagination)
      return <StatePanel title={t('emptyTitle')}>{t('emptyBody')}</StatePanel>;
    return (
      <>
        {visiblePage && isEpoch(visiblePage.stakeEpoch) && (
          <p className="type-caption text-text-secondary">
            {t('snapshotHelp', {
              epoch: format.number(visiblePage.stakeEpoch),
            })}
          </p>
        )}
        {hasPagination && (
          <Pagination
            page={page}
            pageCount={reachablePageCount}
            sequential
            busy={delegators.isFetchingNextPage}
            onPageChange={(nextPage) => void changePage(nextPage)}
          />
        )}
        {renderPagingError()}
        <Table
          caption={t('title')}
          // The enclosing delegators section is already this landmark.
          scrollRegion={false}
          columns={columns}
          rows={rows}
          getRowKey={(row) => `${row.stakeAddress}:${row.txHash}`}
          sort={{
            key: 'epoch',
            direction: order === 'asc' ? 'ascending' : 'descending',
          }}
          onSortChange={(key) => {
            if (key === 'epoch') navigate(order === 'asc' ? 'desc' : 'asc');
          }}
          renderCard={(row) => (
            <div className="gap-space-3 flex min-w-0 flex-col">
              {identity(row)}
              <dl className="gap-x-space-3 gap-y-space-2 grid min-w-0 grid-cols-[auto_minmax(0,1fr)]">
                <dt className="type-caption text-text-secondary">
                  {t('amount')}
                </dt>
                <dd className="type-mono min-w-0 text-end wrap-anywhere">
                  {amount(row)}
                </dd>
                <dt className="type-caption text-text-secondary">
                  {t('since')}
                </dt>
                <dd className="type-body-small min-w-0 text-end">
                  {epoch(row)}
                </dd>
                <dt className="type-caption text-text-secondary">{t('for')}</dt>
                <dd className="type-body-small text-end">{duration(row)}</dd>
              </dl>
              {voterLink(row)}
            </div>
          )}
        />
      </>
    );
  };

  return (
    <section
      aria-label={t('title')}
      className="text-text-primary gap-space-5 flex min-w-0 flex-col"
    >
      <h2 className="sr-only">{t('title')}</h2>
      <div className="gap-space-4 flex flex-wrap items-center justify-between">
        <p role="status" aria-atomic="true" className="type-body-strong">
          {countText}
        </p>
        <div className="md:hidden">
          <SelectButton
            label={t('sortBy')}
            showLabel
            value={order}
            options={[
              { value: 'desc', label: t('epochDesc') },
              { value: 'asc', label: t('epochAsc') },
            ]}
            onValueChange={(value) => {
              if (value === 'asc' || value === 'desc') navigate(value);
            }}
          />
        </div>
      </div>
      {renderResults()}
    </section>
  );
}
