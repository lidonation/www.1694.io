'use client';

import { useId, type ReactNode } from 'react';
import { cx, focusRing } from './classes';
import { Icon } from './Icon';
import { useScrollRegion } from './enclosingLandmark';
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
  compact,
}: {
  column: TableColumn<Row>;
  sort?: TableSort;
  onSortChange?: (key: string) => void;
  compact?: boolean;
}) {
  const direction =
    sort?.key === (column.sortKey ?? column.key) ? sort.direction : undefined;
  const content = (
    <span
      className={cx(
        'gap-space-1 inline-flex items-center',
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
      aria-label={column.sortFromDesktop ? column.header : undefined}
      // Only one header carries aria-sort; an alias column (sortKey) shows the mark only.
      aria-sort={column.sortKey ? undefined : direction}
      style={column.width ? { width: column.width } : undefined}
      className={cx(
        'type-label h-10 align-middle',
        compact ? 'px-space-3' : 'px-space-4',
        column.className,
        column.align === 'end' ? 'text-end' : 'text-start',
        direction ? 'text-text-primary' : 'text-text-secondary',
      )}
    >
      {column.sortable && onSortChange ? (
        <button
          type="button"
          onClick={() => onSortChange(column.sortKey ?? column.key)}
          className={cx(
            'rounded-small ui-hover:text-text-primary min-h-6 cursor-pointer',
            column.sortFromDesktop && 'hidden lg:inline-flex',
            focusRing,
          )}
        >
          {content}
        </button>
      ) : (
        content
      )}
      {column.sortable && onSortChange && column.sortFromDesktop && (
        <span className="lg:hidden">{column.header}</span>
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
  density = 'default',
  tableFrom = 'md',
  cardColumns = 1,
  getRowTestId,
  getRowClassName,
  renderCard,
  scrollRegion = true,
  fullHeight = false,
}: TableProps<Row>) {
  const listLabel = useId();
  // A full-height box clips instead of scrolling, so it is neither a scroll
  // region nor a tab stop, and a minimum width would only be clipped away.
  const region = useScrollRegion(caption, scrollRegion && !fullHeight);
  return (
    <>
      <div
        data-table-scroll
        data-full-height={fullHeight || undefined}
        {...region}
        tabIndex={fullHeight ? undefined : 0}
        className={cx(
          'rounded-medium border-border-subtle bg-surface-raised hidden border',
          tableFrom === 'lg' ? 'lg:block' : 'md:block',
        )}
      >
        <table
          className={cx(
            'w-full table-fixed border-collapse',
            columns.length >= 4 && !fullHeight && 'min-w-xl',
          )}
        >
          <caption className="sr-only">{caption}</caption>
          <thead className="bg-surface-sunken">
            <tr>
              {columns.map((column) => (
                <Header
                  key={column.key}
                  column={column}
                  sort={sort}
                  onSortChange={onSortChange}
                  compact={density === 'compact'}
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
                  data-testid={getRowTestId?.(row)}
                  className={cx(
                    'border-border-subtle ui-hover:bg-state-hover border-t',
                    density === 'compact' && 'h-[92px] lg:h-[68px]',
                    getRowClassName?.(row),
                  )}
                >
                  {columns.map((column) => (
                    <td
                      key={column.key}
                      className={cx(
                        'type-body-small text-text-primary align-middle',
                        density === 'compact'
                          ? 'px-space-3 py-space-2'
                          : 'px-space-4 py-space-4',
                        column.className,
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
      <ul
        aria-labelledby={listLabel}
        className={cx(
          'gap-space-3',
          cardColumns === 2
            ? 'grid grid-cols-1 md:grid-cols-2'
            : 'flex flex-col',
          tableFrom === 'lg' ? 'lg:hidden' : 'md:hidden',
        )}
      >
        {rows.map((row) => (
          <li
            key={getRowKey(row)}
            data-testid={getRowTestId && `${getRowTestId(row)}-card`}
            className={cx(
              'rounded-medium border-border-subtle p-space-4 min-w-0 border',
              getRowClassName ? getRowClassName(row) : 'bg-surface-raised',
            )}
          >
            {renderCard ? (
              renderCard(row)
            ) : (
              <dl className="gap-x-space-4 gap-y-space-2 grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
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
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
