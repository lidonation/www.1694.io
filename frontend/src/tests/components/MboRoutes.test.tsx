import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
import { createAgent } from '@ui-sdk/react/agent';
import { beforeEach, expect, test, vi } from 'vitest';
import { MboDirectory } from '@/components/mbos/MboDirectory';
import { MboDetail } from '@/components/mbos/MboDetail';
import { mboGroupsSchema } from '@/lib/mboGroups';
import fixture from '../../../cypress/fixtures/mbo-groups.json';
import { expectNoAxeViolations, renderUi } from './ui/helpers';
import { detail, detailFor } from './mboDetailFixtures';
vi.mock('@/components/mbos/MboTreasuryContracts', () => ({
  MboTreasuryContracts: () => null,
}));
vi.mock('@/components/mbos/MboCycleFigures', () => ({
  MboCycleFigures: () => null,
  MboCycleSources: () => null,
}));
const nav = vi.hoisted(() => ({
  current: '',
  path: '/en/cardano-mbos-groups',
  router: { replace: vi.fn(), push: vi.fn(), refresh: vi.fn() },
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useSearchParams: () => new URLSearchParams(nav.current),
  usePathname: () => nav.path,
  useRouter: () => nav.router,
}));
const groups = mboGroupsSchema.parse(fixture);
beforeEach(() => {
  nav.current = '';
  nav.path = '/en/cardano-mbos-groups';
  vi.clearAllMocks();
});
test('directory has an accessible heading, real group links, named controls and agent-operated URL state', async () => {
  const agent = createAgent();
  const { container } = renderUi(<MboDirectory groups={groups} />);
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  expect(screen.getByRole('link', { name: 'PRAGMA' })).toHaveAttribute(
    'href',
    '/en/cardano-mbos-groups/pragma',
  );
  expect(JSON.stringify(agent.snapshot())).toContain('Search names');
  await act(async () => {
    const result = await agent.act({
      steps: [{ ref: 'Search names', action: 'setValue', args: ['PRAGMA'] }],
    });
    expect(result.ok, result.error?.message).toBe(true);
  });
  // Cards follow the draft at once; the count and address settle after typing.
  expect(screen.getByRole('list', { name: 'Results' }).children).toHaveLength(
    1,
  );
  expect(screen.getByRole('status', { name: 'Results' })).toHaveTextContent(
    '5 entries',
  );
  expect(nav.router.replace).not.toHaveBeenCalled();
  await vi.waitFor(() =>
    expect(nav.router.replace).toHaveBeenLastCalledWith(
      '/en/cardano-mbos-groups?q=PRAGMA',
      { scroll: false },
    ),
  );
  await vi.waitFor(() =>
    expect(screen.getByRole('status', { name: 'Results' })).toHaveTextContent(
      '1 entry',
    ),
  );
  expect(nav.router.replace).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
  expect(nav.router.replace).toHaveBeenLastCalledWith(
    '/en/cardano-mbos-groups',
    { scroll: false },
  );
  await expectNoAxeViolations(container);
});
test('a burst of typing writes the address once, and a filter chosen mid-burst pushes it with the search', async () => {
  vi.useFakeTimers();
  try {
    renderUi(<MboDirectory groups={groups} />);
    const input = screen.getByRole('searchbox', { name: 'Search names' });
    for (const value of ['P', 'PR', 'PRA'])
      fireEvent.input(input, { target: { value } });
    act(() => vi.advanceTimersByTime(300));
    expect(nav.router.replace).toHaveBeenCalledTimes(1);
    expect(nav.router.replace).toHaveBeenLastCalledWith(
      '/en/cardano-mbos-groups?q=PRA',
      { scroll: false },
    );
    fireEvent.input(input, { target: { value: 'PRAGMA' } });
    fireEvent.click(screen.getByRole('combobox', { name: /Kind/ }));
    fireEvent.click(screen.getByRole('option', { name: 'DAOs' }));
    act(() => vi.advanceTimersByTime(300));
    expect(nav.router.push).toHaveBeenCalledTimes(1);
    expect(nav.router.push).toHaveBeenLastCalledWith(
      '/en/cardano-mbos-groups?q=PRAGMA&kind=dao',
      { scroll: false },
    );
    expect(nav.router.replace).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});
test('unknown-kind notice is shown while the address is corrected', () => {
  nav.current = 'kind=unknown';
  renderUi(<MboDirectory groups={groups} />);
  const notice = screen.getByText(
    'We could not recognise that kind; showing all kinds.',
  );
  expect(notice).toBeVisible();
  const list = screen.getByRole('list', { name: 'Results' });
  expect(list.children).toHaveLength(groups.length);
  expect(
    notice.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});
test('detail shows the selected cycle and links to the unfiltered directory', async () => {
  const group = groups.find((item) => item.slug === 'intersect')!;
  nav.path += `/${group.slug}`;
  nav.current = 'cycle=2025-cardano-budget';
  const { container } = renderUi(
    <MboDetail
      detail={detailFor(group.slug, '2025-cardano-budget')}
      groups={groups}
    />,
  );
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    group.name,
  );
  expect(screen.getByRole('combobox', { name: /Cycle/ })).toHaveTextContent(
    '2025 Cardano Budget · Closed',
  );
  expect(
    screen.getByRole('link', { name: 'All MBOs & Groups' }),
  ).toHaveAttribute('href', '/en/cardano-mbos-groups');
  await expectNoAxeViolations(container);
});

test('Retry refreshes in place and updates the same polite status with a count', async () => {
  const { rerender } = renderUi(<MboDirectory />);
  const status = screen.getByRole('status', { name: 'Results' });
  expect(
    screen.getByRole('heading', { name: 'Could not load MBOs & Groups' }),
  ).toBeVisible();
  expect(
    screen.queryByRole('list', { name: 'Results' }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(nav.router.refresh).toHaveBeenCalledOnce();
  expect(nav.router.push).not.toHaveBeenCalled();
  rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <MboDirectory groups={groups} />
    </NextIntlClientProvider>,
  );
  expect(screen.getByRole('list', { name: 'Results' }).children).toHaveLength(
    5,
  );
  expect(screen.getByRole('status', { name: 'Results' })).toBe(status);
  await waitFor(() => expect(status).toHaveTextContent('5 entries'));
  // The Retry button left with the panel, so focus returns to the search.
  expect(screen.getByRole('searchbox', { name: 'Search names' })).toHaveFocus();
});
