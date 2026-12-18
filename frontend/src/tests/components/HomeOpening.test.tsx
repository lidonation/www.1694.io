import { setPreference, resetPreferences } from '@/lib/preferences/store';
import { act, fireEvent, screen } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { createAgent } from '@ui-sdk/react/agent';
import {
  GovernanceOutlook,
  HomeOpening as HomeOpeningLayout,
} from '@/components/home/HomeOpening';
import { renderUi, expectNoAxeViolations } from './ui/helpers';

const state = vi.hoisted(() => ({
  push: vi.fn(),
  refetch: vi.fn(),
  loading: false,
  error: false,
  metrics: undefined as unknown,
}));
vi.mock('@/navigation', () => ({
  useRouter: () => ({ push: state.push }),
  Link: ({ href, children, ...props }: React.ComponentProps<'a'>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
function HomeOpening() {
  return <HomeOpeningLayout outlook={<GovernanceOutlook />} />;
}

vi.mock('@/hooks/useGetMetricsQuery', () => ({
  useGetMetricsQuery: () => ({
    metrics: state.metrics,
    isMetricsLoading: state.loading,
    isMetricsError: state.error,
    refetchMetrics: state.refetch,
    isMetricsFetching: false,
  }),
}));
const fixture = () => ({
  totalRegisteredDReps: 1204,
  totalActiveDReps: 812,
  totalLiveStake: 0,
  totalVotingPower: 99,
  totalRegisteredStakeAddresses: 1,
  totalProposals: 63,
  liveProposals: 7,
  votingPower: {
    delegatedToDReps: 5210000000,
    alwaysAbstain: 4380000000,
    alwaysNoConfidence: 212460000,
    total: 9802460000,
  },
  treasury: { withdrawn: 312400000, balance: 1680000000, epoch: 594 },
  epoch: 594,
  chainEpoch: 594,
  updatedAt: new Date().toISOString(),
});
beforeEach(() => {
  vi.clearAllMocks();
  state.metrics = fixture();
  state.loading = false;
  state.error = false;
});
test('names the opening and opens the site-wide search overlay', async () => {
  renderUi(<HomeOpening />);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    'Cardano Voltaire Governance & Treasury Explorer',
  );
  fireEvent.click(
    screen.getByRole('button', { name: /Search DReps, actions/ }),
  );
  expect(
    await screen.findByRole('dialog', { name: 'Search 1694.io' }),
  ).toBeVisible();
  expect(
    screen.getByRole('combobox', { name: 'Search 1694.io' }),
  ).toHaveFocus();
  expect(
    screen.getByRole('link', { name: 'Browse all DReps' }),
  ).toHaveAttribute('href', '/dreps/list');
  expect(screen.getByRole('link', { name: 'What is a DRep?' })).toHaveAttribute(
    'href',
    '/dreps',
  );
});
test('renders the metrics scope, two-decimal ada, textual legends and decorative bars', () => {
  const { container } = renderUi(<HomeOpening />);
  expect(screen.getByText('812 / 1,204')).toBeVisible();
  expect(screen.getByText('₳ 5.21B')).toBeVisible();
  expect(screen.getByText('₳ 212.46M')).toBeVisible();
  expect(screen.getByText('/ 63')).toBeVisible();
  expect(screen.queryByText('/ 999')).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'View analytics' })).toHaveAttribute(
    'href',
    '/analytics',
  );
  expect(container.querySelector('[data-live="true"]')).toHaveTextContent('7');
  const segments = [
    ...container.querySelectorAll<HTMLElement>('[data-voting-segment]'),
  ];
  expect(segments).toHaveLength(3);
  expect(
    segments.reduce((sum, n) => sum + Number.parseFloat(n.style.width), 0),
  ).toBeCloseTo(100);
  expect(segments[0].parentElement).toHaveAttribute('aria-hidden', 'true');
});
test('a zero part retains its legend; a zero total has no misleading percentage', () => {
  const data = fixture();
  data.votingPower = {
    delegatedToDReps: 0,
    alwaysAbstain: 0,
    alwaysNoConfidence: 0,
    total: 0,
  };
  data.liveProposals = 0;
  state.metrics = data;
  const { container } = renderUi(<HomeOpening />);
  expect(screen.getByText(/Always no confidence/)).toBeVisible();
  expect(container.querySelector('[data-live="true"]')).toBeNull();
  expect(container.textContent).not.toMatch(/NaN|Infinity/);
});
test.each(['loading', 'error', 'stale', 'unknown', 'fresh'] as const)(
  'is accessible in the %s state and keeps the opening usable',
  async (mode) => {
    state.loading = mode === 'loading';
    state.error = mode === 'error';
    if (mode === 'unknown') state.metrics = undefined;
    if (mode === 'stale') state.metrics = { ...fixture(), epoch: 592 };
    const { container } = renderUi(<HomeOpening />);
    expect(
      screen.getByRole('button', { name: /Search DReps, actions/ }),
    ).toBeEnabled();
    if (mode === 'loading')
      expect(screen.getByText('Loading governance outlook…')).toBeVisible();
    if (mode === 'error') {
      expect(
        screen.getByText('We could not load the governance outlook'),
      ).toBeVisible();
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(state.refetch).toHaveBeenCalledOnce();
    }
    if (mode === 'stale' || mode === 'unknown') {
      expect(screen.getByText('Data may be stale')).toBeVisible();
      const retry = screen.getByRole('button', { name: 'Check again' });
      const analytics = screen.getByRole('link', { name: 'View analytics' });
      expect(retry.parentElement).toBe(analytics.parentElement);
      expect(retry.parentElement).toHaveClass('flex', 'flex-wrap');
      fireEvent.click(retry);
      expect(state.refetch).toHaveBeenCalledOnce();
    }
    if (mode !== 'fresh')
      expect(container.querySelector('[data-live="true"]')).toBeNull();
    await expectNoAxeViolations(container);
  },
);
test('the live number stays mounted across refresh and freshness transitions', () => {
  const { container, rerender } = renderUi(<HomeOpening />);
  const live = container.querySelector('[data-live]');
  state.metrics = { ...fixture(), epoch: 592 };
  rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <HomeOpening />
    </NextIntlClientProvider>,
  );
  expect(container.querySelector('[data-live]')).toBe(live);
});
import { NextIntlClientProvider } from 'next-intl';
import messages from '../../../messages/en.json';
test('agents can find and open the search control', async () => {
  renderUi(<HomeOpening />);
  const agent = createAgent();
  await act(async () => {
    const result = await agent.act({
      steps: [
        {
          ref: 'Search DReps, actions, proposals, surveys, entities…',
          action: 'setOpen',
          args: [true],
        },
      ],
    });
    expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
  });
  expect(await screen.findByRole('dialog')).toBeVisible();
});

test('keeps missing treasury and live counts unknown without falling back to legacy totals', () => {
  state.metrics = {
    ...fixture(),
    treasury: { withdrawn: null, balance: null, epoch: null },
    liveProposals: null,
    totalProposals: undefined,
    updatedAt: null,
  };
  const { container } = renderUi(<HomeOpening />);
  expect(container.textContent).not.toContain('999');
  expect(container.textContent).not.toContain('₳ 0.00');
  expect(
    screen.getByText('Update time unavailable', { exact: false }),
  ).toBeVisible();
  expect(container.querySelector('[data-live="true"]')).toBeNull();
});

test('states the update age in localized relative units when preferred', () => {
  setPreference('dates', 'relative');
  state.metrics = {
    ...fixture(),
    updatedAt: new Date(Date.now() - 60_000).toISOString(),
  };
  const { rerender } = renderUi(<HomeOpening />);
  expect(screen.getByText(/1 minute ago/)).toBeVisible();
  state.metrics = {
    ...fixture(),
    updatedAt: new Date(Date.now() - 3 * 3_600_000).toISOString(),
  };
  rerender(
    <NextIntlClientProvider locale="en" messages={messages}>
      <HomeOpening />
    </NextIntlClientProvider>,
  );
  expect(screen.getByText(/3 hours ago/)).toBeVisible();
  resetPreferences();
});

test('shows no share percentage when no DReps are registered', () => {
  state.metrics = {
    ...fixture(),
    totalActiveDReps: 0,
    totalRegisteredDReps: 0,
  };
  renderUi(<HomeOpening />);
  expect(screen.getByText('0 / 0')).toBeVisible();
  expect(screen.queryByText('0%')).not.toBeInTheDocument();
});
