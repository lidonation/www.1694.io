'use client';

import { useId, type ReactNode } from 'react';
import { cx, focusRing } from './classes';
import { Icon } from './Icon';
import type { TableColumn, TableProps, TableSort } from './navigation.types';

export type {
  SortDirection,
  TableColumn,
  TableProps,
  TableSort,
} from './navigation.types';

function isEmpty(value: ReactNode) {
  return value === null || value === undefined || value === '';
}

function valueClass<Row>(column: TableColumn<Row>) {
  return cx(column.mono && 'font-mono', column.align === 'end' && 'text-end');
}

function Value<Row>({ column, row }: { column: TableColumn<Row>; row: Row }) {
  const value = column.cell(row);
  if (isEmpty(value)) {
    return column.fallback ? (
      <span className="text-text-secondary">{column.fallback}</span>
    ) : null;
  }
  if (column.truncate && typeof value === 'string') {
    return (
      <span title={value} className="block truncate">
        {value}
      </span>
    );
  }
  return <>{value}</>;
}

function SortMark({ direction }: { direction: TableSort['direction'] }) {
  return (
    <Icon
      name={direction === 'ascending' ? 'arrow-up' : 'arrow-down'}
      size={16}
    />
  );
}

function Header<Row>({
  column,
  sort,
  onSortChange,
}: {
  column: TableColumn<Row>;
  sort?: TableSort;
  onSortChange?: (key: string) => void;
}) {
  const direction = sort?.key === column.key ? sort.direction : undefined;
  const content = (
    <span
      className={cx(
        'inline-flex items-center gap-1',
        column.align === 'end' && 'flex-row-reverse',
      )}
    >
      {column.header}
      {direction ? <SortMark direction={direction} /> : null}
    </span>
  );
  return (
    <th
      scope="col"
      aria-sort={direction}
      style={column.width ? { width: column.width } : undefined}
      className={cx(
        'type-label h-10 px-5 align-middle',
        column.align === 'end' ? 'text-end' : 'text-start',
        direction ? 'text-text-primary' : 'text-text-secondary',
      )}
    >
      {column.sortable && onSortChange ? (
        <button
          type="button"
          onClick={() => onSortChange(column.key)}
          className={cx(
            'rounded-small ui-hover:text-text-primary cursor-pointer',
            focusRing,
          )}
        >
          {content}
        </button>
      ) : (
        content
      )}
    </th>
  );
}

export function Table<Row>({
  caption,
  columns,
  rows,
  getRowKey,
  sort,
  onSortChange,
  'data-preview-row': previewRow,
}: TableProps<Row>) {
  const listLabel = useId();
  return (
    <>
      <div className="rounded-medium border-border-subtle bg-surface-raised hidden overflow-hidden border md:block">
        <table className="w-full table-fixed border-collapse">
          <caption className="sr-only">{caption}</caption>
          <thead className="bg-surface-sunken">
            <tr>
              {columns.map((column) => (
                <Header
                  key={column.key}
                  column={column}
                  sort={sort}
                  onSortChange={onSortChange}
                />
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const key = getRowKey(row);
              return (
                <tr
                  key={key}
                  data-preview={previewRow === key ? 'hover' : undefined}
                  className="border-border-subtle ui-hover:bg-state-hover border-t"
                >
                  {columns.map((column) => (
                    <td
                      key={column.key}
                      className={cx(
                        'type-body-small text-text-primary px-5 py-3.5 align-middle',
                        valueClass(column),
                      )}
                    >
                      <Value column={column} row={row} />
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <span id={listLabel} hidden>
        {caption}
      </span>
      <ul aria-labelledby={listLabel} className="flex flex-col gap-3 md:hidden">
        {rows.map((row) => (
          <li
            key={getRowKey(row)}
            className="rounded-medium border-border-subtle bg-surface-raised border p-4"
          >
            <dl className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-4 gap-y-2">
              {columns.map((column) => (
                <div key={column.key} className="contents">
                  <dt className="type-caption-strong text-text-secondary">
                    {column.header}
                  </dt>
                  <dd
                    className={cx(
                      'type-body-small text-text-primary min-w-0 break-words',
                      valueClass(column),
                    )}
                  >
                    <Value column={column} row={row} />
                  </dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}
