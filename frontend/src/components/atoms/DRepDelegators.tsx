'use client';
import { AdaAmount, DateValue } from '@/components/formatting/Values';

import { useEffect, useRef } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useFormatter, useTranslations, useLocale } from 'next-intl';
import { useGetSingleDRepQuery } from '@/hooks/useGetSingleDRepQuery';
import { votingPowerShare } from '@/lib/votingPowerShare';
import { useGetDRepDelegatorsQuery } from '@/hooks/useGetDRepDelegators';
import {
  delegationDuration,
  delegatorsQuery,
  indexedAda,
  isEpoch,
  readDelegatorsSort,
  readDelegatorsState,
  type DelegatorsState,
} from '@/lib/delegators';
import type { Delegator } from '../../../types/api';
import DirectoryDRepId from '../molecules/DirectoryDRepId';
import { Table, type TableColumn } from '../ui/Table';
import { Pagination } from '../ui/Pagination';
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
  const state = readDelegatorsState(new URLSearchParams(params.toString()));
  const { page, sort, order } = state;
  const {
    Delegators: result,
    isDelegatorsLoading,
    isDelegatorsFetching,
    isDelegatorsError,
    refetchDelegators,
  } = useGetDRepDelegatorsQuery(voterId, page, 24, sort, order);
  const busy = isDelegatorsLoading || isDelegatorsFetching;
  const count = useRef<HTMLParagraphElement>(null);
  const previous = useRef({ voterId, page, sort, order });
  const focusCount = useRef(false);

  useEffect(() => {
    const old = previous.current;
    if (old.voterId !== voterId || old.sort !== sort || old.order !== order) {
      focusCount.current = false;
    } else if (old.page !== page) {
      focusCount.current = true;
    }
    previous.current = { voterId, page, sort, order };
    if (!busy && focusCount.current) {
      focusCount.current = false;
      count.current?.focus({ preventScroll: true });
    }
  }, [voterId, page, sort, order, busy]);

  const href = (next: DelegatorsState) =>
    `${pathname}?${delegatorsQuery(new URLSearchParams(params.toString()), next)}`;
  const navigate = (next: DelegatorsState) =>
    router.push(href(next), { scroll: false });
  const changeSort = (key: string) => {
    if (key !== 'power' && key !== 'epoch') return;
    navigate({
      page: 1,
      sort: key,
      order: sort === key && order === 'asc' ? 'desc' : 'asc',
    });
  };
  const unavailable = t('unavailable');
  const duration = (row: Delegator) => {
    const epochs = delegationDuration(
      result?.currentEpoch,
      row.delegationEpoch,
    );
    return epochs === null ? unavailable : t('epochs', { count: epochs });
  };
  const epoch = (row: Delegator) =>
    isEpoch(row.delegationEpoch)
      ? t('epoch', { epoch: format.number(row.delegationEpoch) })
      : unavailable;
  const date = (row: Delegator, hideEpoch = false) => {
    if (!isEpoch(row.delegationEpoch) || !row.delegationTime) return null;
    const timestamp = new Date(row.delegationTime);
    if (!Number.isFinite(timestamp.getTime())) return null;
    return (
      <DateValue
        value={timestamp}
        epoch={row.delegationEpoch}
        hideEpoch={hideEpoch}
      />
    );
  };
  const amount = (row: Delegator) => {
    const value = indexedAda(row.votingPower);
    return value === null ? unavailable : <AdaAmount value={row.votingPower} />;
  };
  const identity = (row: Delegator) =>
    row.stakeAddress ? (
      <DirectoryDRepId id={row.stakeAddress} kind="stake" />
    ) : (
      unavailable
    );
  const voterLink = (row: Delegator) =>
    row.stakeAddress ? (
      <Link href={`/voters/${encodeURIComponent(row.stakeAddress)}`}>
        {t('voterPage')}
      </Link>
    ) : (
      unavailable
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
      sortable: true,
      align: 'end',
      mono: true,
      cell: amount,
      className: 'w-[22%] lg:w-[20%] wide:w-[15%]',
    },
    {
      key: 'share',
      sortKey: 'power',
      header: t('share'),
      sortable: true,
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
      cell: (row) => {
        const chainDate = date(row);
        return (
          <span>
            <span className="wide:hidden">
              {epoch(row)}
              {chainDate && (
                <span className="hidden lg:inline"> · {chainDate}</span>
              )}{' '}
              · <span>{duration(row)}</span>
            </span>
            <span className="wide:inline hidden">
              {date(row, true) ?? unavailable}
            </span>
          </span>
        );
      },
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
  const rows = result?.data ?? [];
  const hasRows = rows.length > 0;
  let countText = t('loading');
  if (isDelegatorsError && !busy) countText = t('countUnavailable');
  else if (!busy && result)
    countText = t('records', { count: result.totalItems });

  const renderResults = () => {
    if (isDelegatorsError || (!busy && !result))
      return (
        <StatePanel
          title={t('errorTitle')}
          actions={[
            {
              children: t('retry'),
              variant: 'secondary',
              // Join an in-flight retry instead of cancelling and restarting it.
              onClick: () => void refetchDelegators({ cancelRefetch: false }),
            },
          ]}
        >
          {t('errorBody')}
        </StatePanel>
      );
    if (!busy && !hasRows) {
      if (result.totalItems > 0)
        return (
          <StatePanel
            title={t('pageEmpty')}
            actions={[
              {
                children: t('firstPage'),
                variant: 'secondary',
                onClick: () => navigate({ ...state, page: 1 }),
              },
            ]}
          >
            {t('pageEmptyBody')}
          </StatePanel>
        );
      return <StatePanel title={t('emptyTitle')}>{t('emptyBody')}</StatePanel>;
    }
    return (
      <>
        <p className="type-caption text-text-secondary">{t('amountHelp')}</p>
        <Table
          caption={t('title')}
          columns={columns}
          rows={busy ? [] : rows}
          getRowKey={(row) =>
            row.stakeAddress ?? `unknown-${rows.indexOf(row)}`
          }
          sort={{
            key: sort,
            direction: order === 'asc' ? 'ascending' : 'descending',
          }}
          onSortChange={changeSort}
          renderCard={(row) => {
            const chainDate = date(row);
            return (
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
                    {chainDate && <> · {chainDate}</>}
                  </dd>
                  <dt className="type-caption text-text-secondary">
                    {t('for')}
                  </dt>
                  <dd className="type-body-small text-end">{duration(row)}</dd>
                </dl>
                {voterLink(row)}
              </div>
            );
          }}
        />
        {busy ? (
          <div
            aria-busy="true"
            aria-label={t('loading')}
            className="flex flex-col gap-3"
          >
            {Array.from({ length: 8 }, (_, index) => (
              <Skeleton key={index} className="h-28 w-full md:h-14" />
            ))}
          </div>
        ) : (
          <Pagination
            page={page}
            pageCount={result.totalPages}
            pageSize={result.itemsPerPage}
            compactOnMobile
            onPageChange={(next) => navigate({ ...state, page: next })}
          />
        )}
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
        <p
          ref={count}
          tabIndex={-1}
          role="status"
          aria-atomic="true"
          className="type-body-strong focus-visible:outline-focus-ring rounded-small focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {countText}
        </p>
        <div className="md:hidden">
          <SelectButton
            label={t('sortBy')}
            showLabel
            value={`${sort}-${order}`}
            options={[
              { value: 'power-desc', label: t('powerDesc') },
              { value: 'power-asc', label: t('powerAsc') },
              { value: 'epoch-desc', label: t('epochDesc') },
              { value: 'epoch-asc', label: t('epochAsc') },
            ]}
            onValueChange={(value) => {
              const choice = readDelegatorsSort(value);
              if (choice) navigate({ page: 1, ...choice });
            }}
          />
        </div>
      </div>
      {renderResults()}
    </section>
  );
}
