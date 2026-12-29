'use client';
import { Button } from '@/components/ui/Button';
import { cx } from '@/components/ui/classes';
import type { TableColumn } from '@/components/ui/Table';
import { useScrollRegion } from '@/components/ui/enclosingLandmark';
import { useLayoutEffect, useRef, useState } from 'react';

/** The shared table column, limited to what a chart data table renders. */
export type ChartDataColumn<T> = Pick<
  TableColumn<T>,
  'key' | 'header' | 'cell' | 'align' | 'mono'
>;

const valueClass = <T,>(column: ChartDataColumn<T>) =>
  cx(column.mono && 'font-mono', column.align === 'end' && 'text-end');

export function ChartDataTable<T>({
  caption,
  columns,
  rows,
  rowKey,
  minWidth = 640,
  preview,
}: {
  caption: string;
  columns: readonly ChartDataColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  minWidth?: number;
  /** Show the first rows, with a button that reveals the rest. */
  preview?: { rows: number; showAllLabel: string };
}) {
  const wrapper = useRef<HTMLDivElement>(null);
  const region = useScrollRegion(caption);
  const [blocks, setBlocks] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const collapsed =
    preview && !expanded && rows.length > preview.rows ? preview : undefined;
  const visibleRows = collapsed ? rows.slice(0, collapsed.rows) : rows;
  const firstRevealed = expanded && preview ? preview.rows : -1;
  useLayoutEffect(() => {
    const node = wrapper.current;
    if (!node) return;
    const measure = () =>
      setBlocks(node.getBoundingClientRect().width < minWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [minWidth]);
  // The button disappears once used, so keyboard focus moves to the first
  // row it revealed instead of falling back to the page.
  useLayoutEffect(() => {
    if (firstRevealed < 0) return;
    wrapper.current
      ?.querySelector<HTMLElement>(`[data-row-index="${firstRevealed}"]`)
      ?.focus();
  }, [firstRevealed]);
  const focusTarget = (index: number) =>
    index === firstRevealed
      ? { tabIndex: -1, 'data-row-index': index }
      : undefined;
  return (
    <div
      ref={wrapper}
      data-chart-data-table
      data-layout={blocks ? 'blocks' : 'table'}
      className="min-w-0"
    >
      {blocks ? (
        <ul aria-label={caption} className="space-y-space-3">
          {visibleRows.map((row, index) => (
            <li
              key={rowKey(row)}
              {...focusTarget(index)}
              className="border-border-subtle rounded-medium p-space-3 border"
            >
              <dl className="space-y-space-2">
                {columns.map((column) => (
                  <div
                    key={column.key}
                    className="gap-x-space-3 gap-y-space-1 flex flex-wrap justify-between"
                  >
                    <dt className="type-caption-strong text-text-secondary wrap-anywhere">
                      {column.header}
                    </dt>
                    <dd
                      className={cx(
                        'type-body-small text-text-primary min-w-0 wrap-anywhere',
                        valueClass(column),
                      )}
                    >
                      {column.cell(row)}
                    </dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      ) : (
        <div data-table-scroll {...region} tabIndex={0}>
          <table className="w-full table-fixed border-collapse">
            <caption className="sr-only">{caption}</caption>
            <thead>
              <tr>
                {columns.map((column) => (
                  <th
                    key={column.key}
                    scope="col"
                    className={cx(
                      'type-caption-strong text-text-secondary p-space-2 align-top wrap-anywhere',
                      column.align === 'end' ? 'text-end' : 'text-start',
                    )}
                  >
                    {column.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row, index) => (
                <tr
                  key={rowKey(row)}
                  {...focusTarget(index)}
                  className="border-border-subtle border-t"
                >
                  {columns.map((column, i) =>
                    i === 0 ? (
                      <th
                        key={column.key}
                        scope="row"
                        className={cx(
                          'type-body-small p-space-2 text-start font-normal wrap-anywhere',
                          valueClass(column),
                        )}
                      >
                        {column.cell(row)}
                      </th>
                    ) : (
                      <td
                        key={column.key}
                        className={cx(
                          'type-body-small p-space-2 align-top wrap-anywhere',
                          valueClass(column),
                        )}
                      >
                        {column.cell(row)}
                      </td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {collapsed ? (
        <div className="mt-space-3">
          <Button variant="secondary" onClick={() => setExpanded(true)}>
            {collapsed.showAllLabel}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
