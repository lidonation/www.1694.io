import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { createAgent } from '@ui-sdk/react/agent';
import { expect, test, vi } from 'vitest';
import { OnChainActionList } from '@/components/governance/OnChainActionList';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import { parseActionListParams } from '@/lib/governanceActionParams';
import type { GovernanceActionsPage } from '@/services/requests/governanceActions.contract';
import { expectNoAxeViolations, renderUi } from './ui/helpers';
const navigation = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => navigation,
  usePathname: () => '/en/cardano-governance-actions',
}));
const id = canonicalGovernanceActionId('ab'.repeat(32))!;
const row: GovernanceActionsPage['data'][number] = {
  id,
  txHash: 'ab'.repeat(32),
  certIndex: 26,
  title: 'Amaru node development',
  type: 'treasury-withdrawal',
  status: 'enacted',
  statusEpoch: 571,
  statusDate: '2025-07-18T00:00:00Z',
  expirationEpoch: null,
  expirationDate: null,
  submissionEpoch: 570,
  submissionDate: '2025-07-13T00:00:00Z',
  withdrawalTotalLovelace: '1500000000000',
  group: { slug: 'amaru', name: 'Amaru' },
  cycle: { slug: 'v2', label: 'v2.1' },
  isMandate: true,
};
const data: GovernanceActionsPage = {
  data: [
    row,
    {
      ...row,
      id: canonicalGovernanceActionId('cd'.repeat(32))!,
      txHash: 'cd'.repeat(32),
      title: null,
      type: 'info',
      group: null,
      cycle: null,
      isMandate: null,
    },
  ],
  totalItems: 21,
  totalPages: 3,
  itemsPerPage: 10,
  currentPage: 1,
  updatedAt: '2026-12-02T00:00:00Z',
  epoch: 670,
  chainEpoch: 670,
  stale: false,
};
const agent = createAgent();
function view(params: Record<string, string> = {}) {
  return renderUi(
    <OnChainActionList
      state={parseActionListParams(params).state}
      result={{
        kind: 'ok',
        data: { ...data, currentPage: Number(params.page ?? 1) },
      }}
    />,
  );
}
test('table and cards show authoritative facts, internal links, missing titles and status dates', () => {
  const { container } = view();
  const table = screen.getByRole('table');
  expect(
    within(table)
      .getAllByRole('columnheader')
      .map((x) => x.textContent),
  ).toEqual([
    'Governance action',
    'Type',
    'Status',
    'Group and cycle',
    'Withdrawal',
  ]);
  const rows = within(table).getAllByRole('row').slice(1);
  expect(rows[0]).toHaveTextContent('Amaru node development');
  expect(rows[0]).toHaveTextContent('Treasury withdrawal');
  expect(rows[0]).toHaveTextContent('Enacted in epoch 571');
  expect(rows[0]).toHaveTextContent('July 18, 2025');
  expect(rows[0]).toHaveTextContent('v2.1 · Mandate action');
  expect(rows[0]).toHaveTextContent('1,500,000.00');
  expect(within(rows[0]).getByRole('link')).toHaveClass('text-action-primary');
  expect(within(rows[0]).getByRole('link')).toHaveAttribute(
    'href',
    `/en/cardano-governance-actions/${id}`,
  );
  expect(
    within(rows[1]).getByRole('link', { name: 'Title unavailable' }),
  ).toHaveAttribute(
    'href',
    expect.stringContaining('/en/cardano-governance-actions/'),
  );
  expect(rows[1].querySelector('td:last-child')).toHaveTextContent('—');
  expect(
    within(rows[1]).getByRole('img', { name: 'no group linked' }),
  ).toHaveTextContent('—');
  expect(container.querySelector('table')?.parentElement).toHaveClass(
    'lg:block',
  );
  for (const card of container.querySelectorAll('section>ul>li'))
    expect(card).toHaveClass('bg-surface-raised');
});
test('a closed vote without an outcome reads as result pending, not expired', () => {
  renderUi(
    <OnChainActionList
      state={parseActionListParams({}).state}
      result={{
        kind: 'ok',
        data: {
          ...data,
          data: [{ ...row, status: 'pending', statusEpoch: 669 }],
        },
      }}
    />,
  );
  const [pending] = within(screen.getByRole('table'))
    .getAllByRole('row')
    .slice(1);
  expect(pending).toHaveTextContent('Result pending');
  expect(pending).toHaveTextContent('Voting ended in epoch 669');
  expect(pending).not.toHaveTextContent('Expired');
  expect(parseActionListParams({ status: 'pending' }).state.status).toBe(
    'pending',
  );
});
test('a copy target is separate from the stretched title link and copies the canonical full ID', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  view();
  const table = screen.getByRole('table');
  const first = within(table).getAllByRole('row')[1];
  const link = within(first).getByRole('link');
  const copy = within(first).getByRole('button', {
    name: 'Copy governance action ID',
  });
  expect(
    link.compareDocumentPosition(copy) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(copy.closest('a')).toBeNull();
  fireEvent.click(copy);
  await waitFor(() =>
    expect(within(first).getByRole('status')).toHaveTextContent(
      'Governance action ID copied',
    ),
  );
  expect(writeText).toHaveBeenCalledWith(id);
});
test('filters reset paging, clear preserves sort, and pager hrefs retain encoded discovery state', async () => {
  view({ q: 'Ada & +', page: '2', sort: 'oldest' });
  const type = screen.getByRole('combobox', { name: /^Type/ });
  type.focus();
  fireEvent.keyDown(type, { key: 'ArrowDown' });
  fireEvent.click(await screen.findByRole('option', { name: 'Info action' }));
  expect(navigation.push).toHaveBeenLastCalledWith(
    '/en/cardano-governance-actions?q=Ada+%26+%2B&type=info&sort=oldest',
    { scroll: false },
  );
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  expect(navigation.push).toHaveBeenLastCalledWith(
    '/en/cardano-governance-actions?sort=oldest',
    { scroll: false },
  );
  const pager = screen.getByRole('navigation', { name: 'Pagination' });
  expect(within(pager).getByRole('link', { name: 'Next' })).toHaveAttribute(
    'href',
    '/en/cardano-governance-actions?q=Ada+%26+%2B&sort=oldest&page=3',
  );
});
test('agent-visible selects have names, take focus and return it on Escape', async () => {
  view();
  const entries = agent
    .snapshot()
    .filter((x) => !x.offPage && x.component !== 'more');
  for (const entry of entries)
    expect(entry.label, `${entry.component} missing name`).toBeTruthy();
  const labels = entries.map((x) => x.label);
  for (const name of [
    'Search by title, action ID or transaction hash',
    'Type',
    'Status',
    'Sort by',
  ])
    expect(labels).toContain(name);
  for (const name of ['Type', 'Status', 'Sort by']) {
    const trigger = screen.getByRole('combobox', {
      name: new RegExp(`^${name}`),
    });
    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    const list = await screen.findByRole('listbox');
    expect(
      list.contains(document.activeElement) || document.activeElement === list,
    ).toBe(true);
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await waitFor(() => expect(trigger).toHaveFocus());
  }
  await act(async () => {
    const result = await agent.act({
      steps: [{ ref: 'Status', action: 'setValue', args: ['Enacted'] }],
    });
    expect(result.ok, result.error?.message).toBe(true);
  });
  expect(navigation.push).toHaveBeenLastCalledWith(
    '/en/cardano-governance-actions?status=enacted',
    { scroll: false },
  );
});
for (const theme of ['light', 'dark'])
  test(`axe: table and cards in ${theme}`, async () => {
    document.documentElement.dataset.theme = theme;
    const { container } = view();
    await expectNoAxeViolations(container);
    delete document.documentElement.dataset.theme;
  });

test('voting uses its deadline while terminal statuses use the selected status fact', () => {
  for (const status of [
    'voting',
    'ratified',
    'enacted',
    'expired',
    'dropped',
  ] as const) {
    const item = {
      ...row,
      status,
      statusEpoch: 571,
      expirationEpoch: 673,
      expirationDate: '2026-12-15T00:00:00Z',
    };
    const { unmount } = renderUi(
      <OnChainActionList
        state={parseActionListParams({}).state}
        result={{ kind: 'ok', data: { ...data, data: [item] } }}
      />,
    );
    const table = screen.getByRole('table');
    expect(table).toHaveTextContent(
      status === 'voting'
        ? 'Voting ends in epoch 673'
        : `${status[0].toUpperCase() + status.slice(1)} in epoch 571`,
    );
    expect(table.querySelector('time')).toHaveAttribute(
      'dateTime',
      status === 'voting'
        ? '2026-12-15T00:00:00.000Z'
        : '2025-07-18T00:00:00.000Z',
    );
    unmount();
  }
});

test('the pager reports the API page size', () => {
  renderUi(
    <OnChainActionList
      state={parseActionListParams({}).state}
      result={{
        kind: 'ok',
        data: { ...data, itemsPerPage: 20, totalPages: 2 },
      }}
    />,
  );
  expect(
    screen.getByRole('navigation', { name: 'Pagination' }),
  ).toHaveTextContent('20 per page');
  expect(
    screen.getByRole('link', { name: 'What is a governance action?' }),
  ).toHaveAttribute('href', '/en/learn/cip-1694#governance-actions');
});
