import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import ProposalsPage from '@/app/[locale]/cardano-governance-proposals/content';
import recorded from './lib/mirWithdrawalsResponses.json';
import { expectNoAxeViolations, renderUi } from './components/ui/helpers';

const nav = vi.hoisted(() => ({ address: '', push: vi.fn() }));
const get = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useRouter: () => ({ replace: vi.fn(), push: nav.push, refresh: vi.fn() }),
  usePathname: () => '/en/cardano-governance-proposals',
  useSearchParams: () => new URLSearchParams(nav.address),
}));
vi.mock('@/services/axiosInstance', () => ({ default: { get } }));

const { directory, list, rows, cycle, summaries } = recorded;
const labels: Record<string, string> = { reserves: 'Reserves, 2020 to 2021' };
const summaryOf = (slug: string) =>
  slug === 'reserves'
    ? summaries.reserves
    : { ...summaries['2024'], cycle: slug };

beforeEach(() => {
  nav.push.mockReset();
  get.mockReset().mockImplementation(async (url: string) => {
    const slug = /cycles\/([^/]+)/.exec(url)?.[1];
    const slugs = new URLSearchParams(nav.address).get('cycle')!.split(',');
    const answer = () => {
      if (url === '/funding-groups') return directory;
      if (url === '/actions-proposals/freshness')
        return { final: true, stale: false, basis: 'final-snapshot' };
      if (slug && url.endsWith('/summary')) return summaryOf(slug);
      if (slug)
        return {
          ...cycle,
          cycle: { ...cycle.cycle, slug, label: labels[slug] ?? slug },
        };
      return {
        ...list,
        cycle: slugs.join(','),
        cycles: slugs.map((value) => ({
          slug: value,
          label: labels[value] ?? value,
          state: 'closed',
          hasAwardReports: false,
        })),
        data: [rows[0], rows[1]],
        total: 2,
      };
    };
    return { data: answer() };
  });
});

const show = (cycles: string) => {
  nav.address = `group=mir-withdrawals&cycle=${cycles}`;
  return renderUi(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ProposalsPage />
    </QueryClientProvider>,
  );
};
const written = () =>
  new URLSearchParams(nav.push.mock.lastCall![0].slice(1)).get('cycle');

test('the menu toggles cycles, stays open and keeps at least one', async () => {
  show('2022');
  const trigger = await screen.findByRole('combobox', { name: 'Cycle' });
  expect(trigger).toHaveTextContent('Cycle: 2022 · Closed');
  trigger.focus();
  act(() => fireEvent.keyDown(trigger, { key: 'ArrowDown' }));
  const option = (name: string) => screen.getByRole('option', { name });
  await act(async () => fireEvent.click(option('2022 · Closed')));
  expect(nav.push).not.toHaveBeenCalled();
  expect(option('2022 · Closed')).toHaveAttribute('aria-selected', 'true');
  await act(async () => fireEvent.click(option('2024 · Closed')));
  // The order of the menu, whichever was chosen first.
  expect(written()).toBe('2024,2022');
  expect(screen.getByRole('listbox')).toBeVisible();
});

test('cycles of one pot show one set of totals', async () => {
  const { container } = show('2024,2022');
  const summary = await screen.findByRole('region', {
    name: 'Totals for 2024 and 2022',
  });
  const cards = within(summary).getAllByRole('article');
  expect(cards).toHaveLength(2);
  expect(cards[0]).toHaveTextContent('308,560,000');
  expect(cards[1]).toHaveTextContent('4');
  expect(screen.getByRole('combobox', { name: 'Cycle' })).toHaveTextContent(
    'Cycle: 2 selected',
  );
  await expectNoAxeViolations(container);
});

test('the treasury and the reserves keep a set of figures each', async () => {
  show('2024,reserves');
  const treasury = await screen.findByRole('region', { name: '2024' });
  const reserves = screen.getByRole('region', {
    name: 'Reserves, 2020 to 2021',
  });
  expect(treasury).toHaveTextContent('154,280,000');
  expect(reserves).toHaveTextContent('913,000,590');
  expect(screen.queryByRole('region', { name: /^Totals/ })).toBeNull();
});

test('summaries that fail end as an error for each cycle, never as totals', async () => {
  const answer = get.getMockImplementation()!;
  let fail!: (reason: Error) => void;
  const pending = new Promise((_, reject) => {
    fail = reject;
  });
  pending.catch(() => {});
  get.mockImplementation((url: string) =>
    url.endsWith('/summary') ? pending : answer(url),
  );
  const { container } = show('2024,2022');
  await screen.findByRole('region', { name: 'Proposal records' });
  const summary = container.querySelector('[data-slot=cycle-summary]')!;
  // The cards of a payment record, and no promise of totals yet.
  expect(summary).toHaveTextContent('Amount withdrawn');
  expect(summary).not.toHaveTextContent('Totals');
  await act(async () => fail(new Error('503')));
  for (const name of ['2024', '2022']) {
    const region = await screen.findByRole('region', { name });
    await waitFor(() => expect(region).toHaveAttribute('aria-busy', 'false'));
    expect(region).toHaveTextContent('—');
  }
  const reads = () =>
    get.mock.calls.filter(([url]) => url.endsWith('/summary')).length;
  const settled = reads();
  await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
  expect(reads()).toBe(settled);
  const figures = container.querySelector('[data-slot=cycle-figures]')!;
  await waitFor(() => expect(figures).toHaveTextContent(/2024.*2022/));
});

test('each card names its own cycle, and the group card gives the dates of each', async () => {
  const { container } = show('2022,reserves');
  const records = await screen.findByRole('region', {
    name: 'Proposal records',
  });
  const cards = within(records).getAllByRole('listitem');
  expect(cards[0]).toHaveTextContent(/^2022/);
  expect(cards[1]).toHaveTextContent(/^Reserves, 2020 to 2021/);
  const dates = await within(
    container.querySelector<HTMLElement>('[data-slot=group-card]')!,
  ).findAllByRole('listitem');
  expect(dates.map((item) => item.textContent)).toEqual([
    expect.stringMatching(/^2022: /),
    expect.stringMatching(/^Reserves, 2020 to 2021: /),
  ]);
});

test('a mandate action names its cycles, and one they share is shown once', async () => {
  const answer = get.getMockImplementation()!;
  const ids: Record<string, string> = { '2024': 'a', '2022': 'a', '2021': 'b' };
  get.mockImplementation(async (url: string) => {
    const slug = /cycles\/([^/]+)$/.exec(url)?.[1];
    const { data } = await answer(url);
    return slug
      ? {
          data: {
            ...data,
            mandateAction: {
              availability: 'unavailable',
              id: ids[slug],
              reason: 'x',
            },
          },
        }
      : { data };
  });
  const { container } = show('2024,2022,2021');
  await waitFor(() =>
    expect(
      [...container.querySelectorAll('[data-slot=mandate-action]')].map(
        (item) => item.querySelector('p')!.textContent,
      ),
    ).toEqual(['2024, 2022', '2021']),
  );
});
