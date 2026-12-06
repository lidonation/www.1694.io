'use client';

import type { ReactNode } from 'react';
import { Link as LocaleLink } from '@/navigation';
import { Button } from '@/components/ui/Button';
import { Table, type TableColumn } from '@/components/ui/Table';
import { cx, focusRing } from '@/components/ui/classes';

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
}: {
  caption: string;
  rows: Row[];
  getRowKey: (row: Row) => string;
  href: (row: Row) => string;
  title: (row: Row) => ReactNode;
  columns: { key: string; header: string; cell: (row: Row) => ReactNode }[];
}) {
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
        <div className="flex flex-col gap-0.5">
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
      tableFrom="lg"
      getRowClassName={() => 'relative bg-surface-raised'}
      renderCard={(row) => (
        <dl className="flex flex-col gap-3">
          {table.map((column) => (
            <div key={column.key} className="flex min-w-0 flex-col gap-0.5">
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
    <nav aria-label="Pages" className="flex gap-3">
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
