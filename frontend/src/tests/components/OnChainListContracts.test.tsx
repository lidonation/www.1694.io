import { fireEvent, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { Table } from '@/components/ui/Table';
import { ActionId } from '@/components/governance/ActionId';
import { actionListCanonical } from '@/lib/onChainActionList';
import { parseActionListParams } from '@/lib/governanceActionParams';
import { renderUi } from './ui/helpers';

test('wide table opts into 1024px and two tablet cards without changing defaults', () => {
  const props = {
    caption: 'Actions',
    columns: [{ key: 'title', header: 'Title', cell: () => 'Action' }],
    rows: [{ id: 'one' }],
    getRowKey: (row: { id: string }) => row.id,
  };
  const { container, unmount } = renderUi(
    <Table {...props} tableFrom="lg" cardColumns={2} />,
  );
  const scroller = screen.getByRole('region', { name: 'Actions' });
  expect(scroller).toHaveClass('hidden', 'lg:block');
  expect(scroller).toHaveAttribute('data-table-scroll');
  expect(scroller).toHaveAttribute('tabindex', '0');
  expect(scroller).toContainElement(
    screen.getByRole('table', { name: 'Actions' }),
  );
  expect(container.querySelector('ul')).toHaveClass(
    'md:grid-cols-2',
    'lg:hidden',
  );
  unmount();
  const base = renderUi(<Table {...props} />);
  expect(base.container.querySelector('table')?.parentElement).toHaveClass(
    'md:block',
  );
  expect(base.container.querySelector('ul')).toHaveClass('md:hidden');
});

test('a short display copies the full ID and announces the explicit outcome', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  renderUi(
    <ActionId
      id="gov_action1full"
      displayId="01234567…#0"
      copiedMessage="Governance action ID copied"
    />,
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'Copy governance action ID' }),
  );
  await waitFor(() =>
    expect(screen.getByRole('status')).toHaveTextContent(
      'Governance action ID copied',
    ),
  );
  expect(writeText).toHaveBeenCalledWith('gov_action1full');
  expect(screen.getByText('01234567…#0')).toBeInTheDocument();
});

test('only default discovery pages may index; normalized page URLs stay self-canonical', () => {
  const canonical = (params: Record<string, string>) =>
    actionListCanonical(parseActionListParams(params).state);
  expect(canonical({ page: '2' })).toEqual({
    query: 'page=2',
    indexable: true,
  });
  for (const params of [
    { q: 'Ada + &' },
    { type: 'info' },
    { status: 'voting' },
    { sort: 'ending' },
  ]) {
    expect(canonical(params).indexable).toBe(false);
  }
  expect(canonical({ sort: 'newest', status: 'wrong' })).toEqual({
    query: '',
    indexable: true,
  });
});
