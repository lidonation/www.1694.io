import { act, fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { Table } from '@/components/ui/Table';
import type { TableColumn } from '@/components/ui/Table';
import { EnclosingLandmark } from '@/components/ui/enclosingLandmark';
import { expectNoAxeViolations, renderUi } from './helpers';

type DRep = { id: string; name?: string; power: string; delegators: string };

const rows: DRep[] = [
  {
    id: 'drep1y2x7w0qk…k9qf4',
    name: 'Ada Lovelace',
    power: '₳ 12,345,678',
    delegators: '1,204',
  },
  { id: 'drep1qf8u2m4c…7xw2a', power: '₳ 0', delegators: '0' },
];

const columns: TableColumn<DRep>[] = [
  {
    key: 'name',
    header: 'DRep',
    cell: (row) => row.name,
    truncate: true,
    fallback: 'No name provided',
  },
  { key: 'id', header: 'DRep ID', cell: (row) => row.id, mono: true },
  {
    key: 'power',
    header: 'Voting power',
    cell: (row) => row.power,
    mono: true,
    align: 'end',
    sortable: true,
  },
  {
    key: 'delegators',
    header: 'Delegators',
    cell: (row) => row.delegators,
    mono: true,
    align: 'end',
    sortable: true,
  },
];

function renderTable(extra: Partial<Parameters<typeof Table<DRep>>[0]> = {}) {
  return renderUi(
    <Table
      caption="DReps"
      columns={columns}
      rows={rows}
      getRowKey={(row) => row.id}
      sort={{ key: 'power', direction: 'descending' }}
      {...extra}
    />,
  );
}

describe('Table', () => {
  test('a captioned table with the sorted column marked', () => {
    renderTable();
    const table = screen.getByRole('table', { name: 'DReps' });
    const power = within(table).getByRole('columnheader', {
      name: /Voting power/,
    });
    expect(power).toHaveAttribute('aria-sort', 'descending');
    expect(
      within(table).getByRole('columnheader', { name: 'Delegators' }),
    ).not.toHaveAttribute('aria-sort');
    expect(power.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  test('an aliased sort column shows the mark but leaves aria-sort to the sorted column', () => {
    renderTable({
      columns: [
        ...columns,
        {
          key: 'share',
          sortKey: 'power',
          header: 'Share',
          cell: () => '1%',
          sortable: true,
        },
      ],
      onSortChange: () => {},
    });
    const table = screen.getByRole('table');
    const share = within(table).getByRole('columnheader', { name: /Share/ });
    expect(share).not.toHaveAttribute('aria-sort');
    expect(share.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(
      within(table).getByRole('columnheader', { name: /Voting power/ }),
    ).toHaveAttribute('aria-sort', 'descending');
    expect(table.querySelectorAll('th[aria-sort]')).toHaveLength(1);
  });

  test('IDs and figures use the mono face, figures align right, names truncate', () => {
    renderTable();
    const table = screen.getByRole('table');
    const cell = within(table).getByRole('cell', { name: '₳ 12,345,678' });
    expect(cell).toHaveClass('font-mono', 'text-end');
    expect(
      within(table).getByRole('cell', { name: 'drep1y2x7w0qk…k9qf4' }),
    ).toHaveClass('font-mono');
    const name = within(table).getByText('Ada Lovelace');
    expect(name).toHaveClass('truncate');
    expect(name).toHaveAttribute('title', 'Ada Lovelace');
    expect(table).toHaveClass('table-fixed');
  });

  test('a missing name reads its fallback in secondary text; other empty cells stay empty', () => {
    renderUi(
      <Table
        caption="DReps"
        columns={columns}
        rows={[{ ...rows[1], delegators: '' }]}
        getRowKey={(row) => row.id}
      />,
    );
    const table = screen.getByRole('table');
    expect(within(table).getByText('No name provided')).toHaveClass(
      'text-text-secondary',
    );
    expect(within(table).getAllByRole('cell').at(-1)).toBeEmptyDOMElement();
  });

  test('rows hover in state-hover', () => {
    renderTable();
    const [, first] = within(screen.getByRole('table')).getAllByRole('row');
    expect(first).toHaveClass('ui-hover:bg-state-hover');
  });

  test('below 768 px it is a list of label and value pairs', () => {
    renderTable();
    const table = screen.getByRole('table');
    expect(table.parentElement).toHaveClass('hidden', 'md:block');
    const list = screen.getByRole('list', { name: 'DReps' });
    expect(list).toHaveClass('md:hidden');
    const cards = within(list).getAllByRole('listitem');
    expect(cards).toHaveLength(2);
    const terms = within(cards[0])
      .getAllByRole('term')
      .map((term) => term.textContent);
    expect(terms).toEqual(['DRep', 'DRep ID', 'Voting power', 'Delegators']);
    expect(within(cards[0]).getByText('₳ 12,345,678')).toHaveClass('font-mono');
    expect(within(cards[1]).getByText('No name provided')).toBeInTheDocument();
  });

  test('sortable headers become buttons when the screen sorts', () => {
    const onSortChange = vi.fn();
    renderTable({ onSortChange });
    const button = within(screen.getByRole('table')).getByRole('button', {
      name: 'Delegators',
    });
    expect(button).toHaveClass(
      'ui-focus:outline-2',
      'ui-focus:outline-offset-2',
      'ui-focus:outline-focus-ring',
    );
    act(() => {
      fireEvent.click(button);
    });
    expect(onSortChange).toHaveBeenCalledWith('delegators');
    expect(
      within(screen.getByRole('table')).queryByRole('button', { name: 'DRep' }),
    ).toBeNull();
  });

  test.each([
    ['static', {}],
    ['sortable', { onSortChange: () => {} }],
    [
      'ascending',
      { sort: { key: 'delegators', direction: 'ascending' as const } },
    ],
  ])('%s has no axe violations', async (_, extra) => {
    const { container } = renderTable(extra);
    await expectNoAxeViolations(container);
  });
});
test('a scroller inside a landmark of the same name is not a second region', () => {
  renderUi(
    <section aria-label="DReps">
      <EnclosingLandmark.Provider value="DReps">
        <Table
          caption="DReps"
          columns={columns}
          rows={rows}
          getRowKey={(row) => row.id}
        />
        <Table
          caption="Delegators"
          columns={columns}
          rows={rows}
          getRowKey={(row) => row.id}
        />
      </EnclosingLandmark.Provider>
    </section>,
  );
  expect(
    screen.getAllByRole('region').map((n) => n.getAttribute('aria-label')),
  ).toEqual(['DReps', 'Delegators']);
  const own = screen.getByRole('table', { name: 'DReps' }).parentElement!;
  expect(own).not.toHaveAttribute('role');
  expect(own).toHaveAttribute('tabindex', '0');
});

test('a full-height table opts out of the scroll box through its own attribute', () => {
  const { container, rerender } = renderUi(
    <Table
      caption="DReps"
      columns={columns}
      rows={rows}
      getRowKey={(r) => r.id}
      fullHeight
    />,
  );
  expect(container.querySelector('[data-table-scroll]')).toHaveAttribute(
    'data-full-height',
    'true',
  );
  rerender(
    <Table
      caption="DReps"
      columns={columns}
      rows={rows}
      getRowKey={(r) => r.id}
    />,
  );
  expect(container.querySelector('[data-table-scroll]')).not.toHaveAttribute(
    'data-full-height',
  );
});

test('a full-height table is not a scroll region, tab stop or clipped minimum width', () => {
  const wide = [...columns, ...columns].map((c, i) => ({
    ...c,
    key: `${String(c.key)}-${i}`,
  }));
  const { container } = renderUi(
    <Table
      caption="DReps"
      columns={wide}
      rows={rows}
      getRowKey={(r) => r.id}
      fullHeight
    />,
  );
  const box = container.querySelector('[data-table-scroll]');
  expect(box).not.toHaveAttribute('role');
  expect(box).not.toHaveAttribute('tabindex');
  expect(box?.querySelector('table')).not.toHaveClass('min-w-xl');
});

test('the global stylesheet lifts the height cap for full-height tables', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(
    `${__dirname}/../../../assets/styles/globals.css`,
    'utf8',
  );
  expect(css).toMatch(
    /\[data-table-scroll\]\[data-full-height\]\s*\{\s*max-block-size:\s*none;/,
  );
  // Clipping (not scrolling) keeps the sticky header pinned to the page.
  expect(css).toMatch(
    /\[data-table-scroll\]\[data-full-height\]\s*\{[^}]*overflow:\s*clip;/,
  );
});

test('the survey, DRep and governance action lists grow with the page', async () => {
  const { readFileSync } = await import('node:fs');
  for (const file of [
    'surveys/SurveyList.tsx',
    'molecules/DRepsTable.tsx',
    'governance/OnChainActionList.tsx',
  ]) {
    const source = readFileSync(
      `${__dirname}/../../../components/${file}`,
      'utf8',
    );
    expect(source, file).toMatch(/<Table\b[^>]*?\bfullHeight\b/);
  }
});

test('a dense table keeps its first column in view and leaves the other densities alone', () => {
  const { unmount } = renderTable({ density: 'dense' });
  const cells = (role: string) =>
    within(screen.getByRole('table')).getAllByRole(role);
  expect(
    cells('columnheader').map((cell) => cell.classList.contains('sticky')),
  ).toEqual([true, false, false, false]);
  for (const row of cells('row').slice(1)) {
    expect(row).toHaveClass('h-12');
    const [first, ...others] = within(row).getAllByRole('cell');
    expect(first).toHaveClass('sticky', 'bg-surface-raised');
    for (const cell of others) expect(cell).not.toHaveClass('sticky');
  }
  unmount();
  renderTable({ density: 'compact' });
  expect(screen.getByRole('table').querySelector('.sticky')).toBeNull();
});
