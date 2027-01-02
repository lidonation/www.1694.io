import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { useSyncExternalStore } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { GovernanceActionTabs } from '@/components/governance/GovernanceActionTabs';
import { ActionTreasury } from '@/components/governance/GovernanceActionFunding';
import { actionWorkFixture } from '@/dev/fixtures/actionWork';
import { trackedTreasury } from '@/dev/fixtures/treasuryTracking';
import { ACTION_TABS_ID, hasWorkDone, workDonePath } from '@/lib/actionWorkTab';
import { governanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';
import { getGovernanceActionWork } from '@/services/requests/governanceActions';
import fixture from '../../../cypress/fixtures/governance-action-route.json';
import { expectNoAxeViolations, renderUi } from './ui/helpers';

// Next.js keeps usePathname in step with the history; jsdom has no router.
const moved = new Set<() => void>();
const tell = () => moved.forEach((listener) => listener());
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh: vi.fn(), prefetch: vi.fn(), push: vi.fn() }),
  usePathname: () =>
    useSyncExternalStore(
      (listener) => {
        moved.add(listener);
        return () => moved.delete(listener);
      },
      () => window.location.pathname,
    ),
}));
vi.mock('@/services/requests/governanceActions', () => ({
  getGovernanceActionWork: vi.fn(),
}));
const read = vi.mocked(getGovernanceActionWork);
const pushState = window.history.pushState.bind(window.history);

const record = (
  over: object = { status: 'enacted', type: 'treasury-withdrawal' },
) =>
  governanceActionDetailRecord.parse({
    ...structuredClone(fixture.record),
    treasury: trackedTreasury('ada'),
    ...over,
  });
const page = `/en${workDonePath(fixture.record.id).replace(/\/work$/, '')}`;
function show(data = record()) {
  return renderUi(
    <QueryClientProvider client={new QueryClient()}>
      <ActionTreasury
        treasury={data.treasury}
        status={data.status}
        groupName=""
        workPath={hasWorkDone(data) ? workDonePath(data.id) : undefined}
      />
      <GovernanceActionTabs record={data} />
    </QueryClientProvider>,
  );
}
const tab = (name: string) => screen.getByRole('tab', { name });

beforeEach(() => {
  read.mockResolvedValue({ kind: 'ok', data: actionWorkFixture() });
  vi.spyOn(window.history, 'pushState').mockImplementation((...args) => {
    pushState(...args);
    act(tell);
  });
  pushState(null, '', page);
});
afterEach(() => {
  vi.restoreAllMocks();
  read.mockReset();
});

test('a funded action opens on what it asks for, and reads no work until asked', async () => {
  const { container } = show();
  expect(tab('What it asks for')).toHaveAttribute('aria-selected', 'true');
  expect(
    screen.getByRole('heading', { name: 'What it asks for' }),
  ).toBeVisible();
  expect(read).not.toHaveBeenCalled();
  fireEvent.click(tab('Work done'));
  expect(window.location.pathname).toBe(`${page}/work`);
  expect(read).toHaveBeenCalledTimes(1);
  expect(
    await screen.findByRole('region', { name: 'Work in the code' }),
  ).toBeVisible();
  // The published text stays in the page for search engines.
  expect(container.textContent).toContain(fixture.record.anchor.abstract);
  await expectNoAxeViolations(container);
  fireEvent.click(tab('What it asks for'));
  expect(window.location.pathname).toBe(page);
});

test('the shared address opens Work done and goes to it, and Back leaves it', async () => {
  const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
  pushState(null, '', `${page}/work`);
  const { container } = show();
  expect(tab('Work done')).toHaveAttribute('aria-selected', 'true');
  expect(scroll).toHaveBeenCalledTimes(1);
  expect(container.textContent).toContain(fixture.record.anchor.abstract);
  pushState(null, '', page);
  act(tell);
  expect(tab('What it asks for')).toHaveAttribute('aria-selected', 'true');
});

test('the treasury card links to the tab and lists no milestone itself', async () => {
  const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
  show();
  const link = screen.getByRole('link', {
    name: 'See the milestones and the work done',
  });
  expect(link).toHaveAttribute('href', `${page}/work`);
  expect(screen.queryByText('Milestone 1')).toBeNull();
  fireEvent.click(link);
  expect(tab('Work done')).toHaveAttribute('aria-selected', 'true');
  expect(scroll).toHaveBeenCalled();
  // The next Tab key goes on from the tabs, not from the card above them.
  expect(document.activeElement).toHaveAttribute('id', ACTION_TABS_ID);
  expect(document.activeElement).toContainElement(tab('Work done'));
  await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
});

test.each([
  { status: 'voting', type: 'treasury-withdrawal' },
  { status: 'ratified', type: 'treasury-withdrawal' },
  { status: 'enacted', type: 'info', treasury: null },
])('an action that is $status and $type keeps its single card', (over) => {
  show(record(over));
  expect(screen.queryByRole('tablist')).toBeNull();
  expect(
    screen.getByRole('region', { name: 'What it asks for' }),
  ).toBeVisible();
  expect(screen.queryByRole('link', { name: /work done/ })).toBeNull();
});
