'use client';

import { useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Link as LocaleLink } from '@/navigation';
import { SiteNotFound } from '@/app/[locale]/not-found';
import { Button } from '@/components/ui/Button';
import { StatePanel } from '@/components/ui/StatePanel';
import { Table, type TableColumn } from '@/components/ui/Table';
import { cx, focusRing } from '@/components/ui/classes';
import { emptyQueues, loadFailed, pastTheEnd } from '@/lib/reviewCopy';
import {
  reviewNotFound,
  type CountedQueue,
} from '@/services/requests/reviewer';
import { ListStates } from './ReviewChrome';
import { reviewKey, useReviewSession } from './useReview';

type QueueTableProps<Row> = {
  caption: string;
  getRowKey: (row: Row) => string;
  href: (row: Row) => string;
  title: (row: Row) => ReactNode;
  columns: { key: string; header: string; cell: (row: Row) => ReactNode }[];
  tableFrom?: 'md' | 'lg';
};

/**
 * One counted queue read page by page: not found for anyone off the list, then
 * loading, could not load, nothing waiting, or the table with Previous and Next.
 */
export function QueueList<Row>({
  queue,
  load,
  ...table
}: QueueTableProps<Row> & {
  queue: CountedQueue;
  load: (
    page: number,
    signal: AbortSignal,
  ) => Promise<{ data: Row[]; next: boolean }>;
}) {
  const pathname = usePathname();
  const { identity } = useReviewSession();
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: reviewKey(identity, queue, page),
    queryFn: ({ signal }) => load(page, signal),
    retry: false,
    refetchOnWindowFocus: false,
  });
  if (reviewNotFound(query.error)) return <SiteNotFound pathname={pathname} />;
  const rows = query.data?.data ?? [];
  const empty = page === 1 ? emptyQueues[queue] : pastTheEnd;
  return (
    <ListStates
      loading={query.isPending}
      failed={query.isError}
      onRetry={() => void query.refetch()}
      failedCopy={loadFailed(queue)}
    >
      {rows.length ? (
        <QueueTable {...table} rows={rows} />
      ) : (
        <StatePanel headingLevel={2} title={empty.title}>
          {empty.body}
        </StatePanel>
      )}
      <Pages page={page} next={Boolean(query.data?.next)} onPage={setPage} />
    </ListStates>
  );
}

/**
 * A queue's table from 1024 px and one card per item below it. The first cell
 * links to the item and covers its row, so each row is one tab stop
 * (spec 18 section 10).
 */
export function QueueTable<Row>({
  caption,
  rows,
  getRowKey,
  href,
  title,
  columns,
  tableFrom = 'lg',
}: QueueTableProps<Row> & { rows: Row[] }) {
  const link = (row: Row) => (
    <LocaleLink
      href={href(row)}
      className={cx(
        'text-action-primary rounded-small type-body-strong after:absolute after:inset-0 after:content-[""]',
        focusRing,
      )}
    >
      {title(row)}
    </LocaleLink>
  );
  const [first, ...rest] = columns;
  const table: TableColumn<Row>[] = [
    {
      key: first.key,
      header: first.header,
      cell: (row) => (
        <div className="gap-space-1 flex flex-col">
          {link(row)}
          {first.cell(row)}
        </div>
      ),
    },
    ...rest,
  ];
  return (
    <Table
      caption={caption}
      columns={table}
      rows={rows}
      getRowKey={getRowKey}
      tableFrom={tableFrom}
      getRowClassName={() => 'relative bg-surface-raised'}
      renderCard={(row) => (
        <dl className="gap-space-3 flex flex-col">
          {table.map((column) => (
            <div key={column.key} className="gap-space-1 flex min-w-0 flex-col">
              <dt className="type-caption-strong text-text-secondary">
                {column.header}
              </dt>
              <dd className="type-body-small min-w-0 wrap-anywhere">
                {column.cell(row)}
              </dd>
            </div>
          ))}
        </dl>
      )}
    />
  );
}

/** Previous and Next for a list read page by page. */
export function Pages({
  page,
  next,
  onPage,
}: {
  page: number;
  next: boolean;
  onPage: (page: number) => void;
}) {
  if (page === 1 && !next) return null;
  return (
    <nav aria-label="Pages" className="gap-space-3 flex">
      <Button
        variant="secondary"
        disabled={page === 1}
        onClick={() => onPage(page - 1)}
      >
        Previous
      </Button>
      <Button
        variant="secondary"
        disabled={!next}
        onClick={() => onPage(page + 1)}
      >
        Next
      </Button>
    </nav>
  );
}
