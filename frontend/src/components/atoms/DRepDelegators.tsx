'use client';
import { AdaAmount } from '@/components/formatting/Values';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useFormatter, useTranslations, useLocale } from 'next-intl';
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
import { Table, type TableColumn } from '../ui/Table';
import { Button } from '../ui/Button';
import { SelectButton } from '../ui/SelectButton';
import { Link } from '../ui/Link';
import { StatePanel } from '../ui/StatePanel';
import { Skeleton } from '../ui/LoadingPlaceholder';

export default function DRepDelegators({ voterId }: { voterId: string }) {
  const t = useTranslations('delegators');
  const locale = useLocale();
  const { dRep } = useGetSingleDRepQuery(voterId);
  const votingPower = dRep?.voting_power;
  const format = useFormatter();
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const order = readDelegatorsOrder(new URLSearchParams(params.toString()));
  const delegators = useGetDRepDelegatorsQuery(voterId, order);
  const { rows } = delegators;
  const firstLoad = delegators.isLoading && rows.length === 0;

  const navigate = (next: DelegatorOrder) =>
    router.push(
      `${pathname}?${delegatorsQuery(new URLSearchParams(params.toString()), next)}`,
      { scroll: false },
    );
  const unavailable = t('unavailable');
  const duration = (row: Delegator) => {
    const epochs = delegationDuration(
      delegators.currentEpoch,
      row.delegationEpoch,
    );
    return epochs === null ? unavailable : t('epochs', { count: epochs });
  };
  const epoch = (row: Delegator) =>
    isEpoch(row.delegationEpoch)
      ? t('epoch', { epoch: format.number(row.delegationEpoch) })
      : unavailable;
  const amount = (row: Delegator) => <AdaAmount value={row.votingPower} />;
  const identity = (row: Delegator) => (
    <DirectoryDRepId id={row.stakeAddress} kind="stake" />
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

  const renderMore = () => {
    if (delegators.isStaleCursor)
      return (
        <div className="flex flex-wrap items-center gap-3">
          <p className="type-body-small">{t('staleCursor')}</p>
          <Button variant="secondary" onClick={() => void delegators.restart()}>
            {t('restart')}
          </Button>
        </div>
      );
    if (delegators.isNextPageError)
      return (
        <div className="flex flex-wrap items-center gap-3">
          <p className="type-body-small">{t('nextFailed')}</p>
          <Button
            variant="secondary"
            onClick={() => void delegators.fetchNextPage()}
          >
            {t('retry')}
          </Button>
        </div>
      );
    if (!delegators.hasNextPage) return null;
    return (
      <div>
        <Button
          pending={delegators.isFetchingNextPage}
          pendingLabel={t('loadingMore')}
          onClick={() => void delegators.fetchNextPage()}
        >
          {t('loadMore')}
        </Button>
      </div>
    );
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
          className="flex flex-col gap-3"
        >
          {Array.from({ length: 8 }, (_, index) => (
            <Skeleton key={index} className="h-28 w-full md:h-14" />
          ))}
        </div>
      );
    if (!rows.length)
      return <StatePanel title={t('emptyTitle')}>{t('emptyBody')}</StatePanel>;
    return (
      <>
        {delegators.stakeEpoch !== null && (
          <p className="type-caption text-text-secondary">
            {t('snapshotHelp', {
              epoch: format.number(delegators.stakeEpoch),
            })}
          </p>
        )}
        <Table
          caption={t('title')}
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
            <div className="flex min-w-0 flex-col gap-3">
              {identity(row)}
              <dl className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2">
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
        {renderMore()}
      </>
    );
  };

  return (
    <section
      aria-label={t('title')}
      className="text-text-primary flex min-w-0 flex-col gap-6"
    >
      <h2 className="sr-only">{t('title')}</h2>
      <div className="flex flex-wrap items-center justify-between gap-4">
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
