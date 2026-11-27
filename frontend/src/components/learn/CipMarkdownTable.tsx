'use client';

import { Children, isValidElement, type ReactNode } from 'react';
import { Table } from '@/components/ui/Table';

function elementChildren(node: ReactNode): ReactNode[] {
  return isValidElement<{ children?: ReactNode }>(node)
    ? Children.toArray(node.props.children)
    : [];
}
function textContent(node: ReactNode): string {
  if (Array.isArray(node)) return node.map(textContent).join('');
  return typeof node === 'string' || typeof node === 'number'
    ? String(node)
    : elementChildren(node).map(textContent).join('');
}
export function CipMarkdownTable({ children }: { children?: ReactNode }) {
  const parts = Children.toArray(children);
  const headers = elementChildren(elementChildren(parts[0])[0]).map((cell) =>
    elementChildren(cell),
  );
  const rows = elementChildren(parts[1]).map((row, index) => ({
    key: String(index),
    cells: elementChildren(row).map((cell) => elementChildren(cell)),
  }));
  return (
    <Table
      caption={headers.map(textContent).join(' / ')}
      columns={headers.map((header, index) => ({
        key: String(index),
        header: textContent(header),
        cell: (row: (typeof rows)[number]) => row.cells[index],
      }))}
      rows={rows}
      getRowKey={(row) => row.key}
    />
  );
}
