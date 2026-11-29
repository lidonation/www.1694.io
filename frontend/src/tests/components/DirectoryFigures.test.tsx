import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { createAgent } from '@ui-sdk/react/agent';
import { DirectoryFigures } from '@/components/directory/DirectoryFigures';
import { GovernanceOutlook } from '@/components/home/HomeOpening';
import { renderUi, expectNoAxeViolations } from './ui/helpers';

const state = vi.hoisted(() => ({
  loading: false,
  error: false,
  metrics: undefined as unknown,
}));
vi.mock('@/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  Link: ({ href, children, ...props }: React.ComponentProps<'a'>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock('@/hooks/useGetMetricsQuery', () => ({
  useGetMetricsQuery: () => ({
    metrics: state.metrics,
    isMetricsLoading: state.loading,
    isMetricsError: state.error,
    refetchMetrics: vi.fn(),
    isMetricsFetching: false,
  }),
}));
vi.mock('@/components/metrics/GovernanceFigures', async (original) => {
  const actual =
    await original<typeof import('@/components/metrics/GovernanceFigures')>();
  return {
    ...actual,
    ActiveDRepsFigure: (
      props: React.ComponentProps<typeof actual.ActiveDRepsFigure>,
    ) => (
      <div data-shared-figure="active">
        <actual.ActiveDRepsFigure {...props} />
      </div>
    ),
    VotingPowerFigure: (
      props: React.ComponentProps<typeof actual.VotingPowerFigure>,
    ) => (
      <div data-shared-figure="voting">
        <actual.VotingPowerFigure {...props} />
      </div>
    ),
  };
});

const fixture = () => ({
  totalRegisteredDReps: 1204,
  totalActiveDReps: 812,
  totalLiveStake: 0,
  totalVotingPower: 99,
  totalGovernanceActions: 999,
  totalRegisteredStakeAddresses: 1312044,
  totalProposals: 63,
  liveProposals: 7,
  votingPower: {
    delegatedToDReps: 5210000000,
    alwaysAbstain: 4380000000,
    alwaysNoConfidence: 212460000,
    total: 9802460000,
  },
  votingPowerConcentration: {
    top10: 38.4,
    top25: 56.2,
    top50: 71.6,
    top100: 86.9,
  },
  drepTurnout: {
    percentage: 64.2,
    actionCount: 9,
    windowEpochs: 6,
    denominator: 'epoch_snapshot',
    voteCount: 3120,
    storedPowerVoteCount: 3120,
    missingPowerVoteCount: 0,
  },
  epoch: 594,
  chainEpoch: 594,
  updatedAt: new Date(Date.now() - 3 * 60_000).toISOString(),
});
const labels = [
  'Active / registered DReps',
  'Voting power',
  'Voting power concentration',
  'Addresses delegating to DReps',
  'DRep turnout',
];
const turnoutCaption =
  'Share of active DRep voting power that voted, averaged over the governance actions that closed in the last 6 epochs';
const figure = (container: HTMLElement, name: string) =>
  container.querySelector<HTMLElement>(`[data-figure="${name}"]`)!;

beforeEach(() => {
  state.metrics = fixture();
  state.loading = false;
  state.error = false;
});

test('renders the five figures with their values and shares as text', () => {
  const { container } = renderUi(<DirectoryFigures />);
  expect(
    [...container.querySelectorAll('[data-figure]')].map(
      (node) => (node as HTMLElement).dataset.figure,
    ),
  ).toEqual(['active', 'voting', 'concentration', 'addresses', 'turnout']);
  for (const label of labels) expect(screen.getByText(label)).toBeVisible();

  const active = within(figure(container, 'active'));
  expect(active.getByText('812 / 1,204')).toBeVisible();
  expect(active.getByText('67%')).toBeVisible();

  const voting = within(figure(container, 'voting'));
  expect(voting.getByText('₳ 9.8B')).toBeVisible();
  expect(voting.getByText(/Delegated to DReps · 53%/)).toBeVisible();
  expect(voting.getByText('₳ 5.21B')).toBeVisible();
  expect(voting.getByText(/Always abstain · 45%/)).toBeVisible();
  expect(voting.getByText('₳ 4.38B')).toBeVisible();
  expect(voting.getByText(/Always no confidence · 2%/)).toBeVisible();
  expect(voting.getByText('₳ 212.46M')).toBeVisible();

  const concentration = within(figure(container, 'concentration'));
  expect(
    concentration.getAllByRole('term').map((term) => term.textContent),
  ).toEqual(['Top 10', 'Top 25', 'Top 50', 'Top 100']);
  for (const share of ['38%', '56%', '72%', '87%'])
    expect(concentration.getByText(share)).toBeVisible();
  expect(
    concentration.getByText(
      'Share of the voting power delegated to DReps that the largest DReps hold',
    ),
  ).toBeVisible();

  expect(
    within(figure(container, 'addresses')).getByText('1,312,044'),
  ).toBeVisible();

  const turnout = within(figure(container, 'turnout'));
  expect(turnout.getByText('64%')).toBeVisible();
  expect(turnout.getByText(turnoutCaption)).toBeVisible();
});

test('the fourth figure is never called registered stake addresses', () => {
  const { container } = renderUi(<DirectoryFigures />);
  expect(
    within(figure(container, 'addresses')).getByText(
      'Addresses delegating to DReps',
    ),
  ).toBeVisible();
  expect(container.textContent).not.toMatch(/registered stake addresses/i);
});

test('on a phone the last three figures and the voting power rows stay folded until asked for', () => {
  const { container } = renderUi(<DirectoryFigures />);
  const folded = () =>
    [...container.querySelectorAll<HTMLElement>('[data-phone-fold]')].map(
      (node) => [
        node.dataset.figure ?? node.dataset.votingBreakdown,
        node.dataset.phoneFold,
        node.className.includes('max-md:hidden'),
      ],
    );
  expect(folded()).toEqual([
    ['', 'closed', true],
    ['concentration', 'closed', true],
    ['addresses', 'closed', true],
    ['turnout', 'closed', true],
  ]);
  expect(figure(container, 'active')).not.toHaveAttribute('data-phone-fold');
  expect(figure(container, 'voting')).not.toHaveAttribute('data-phone-fold');

  const toggle = screen.getByRole('button', { name: 'Show all figures' });
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(toggle.parentElement).toHaveClass('md:hidden');
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  expect(toggle).toHaveAccessibleName('Show fewer figures');
  expect(folded().map(([, fold, hidden]) => [fold, hidden])).toEqual(
    Array(4).fill(['open', false]),
  );
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(toggle).toHaveAccessibleName('Show all figures');
});

test('a failed request shows a dash for every value and keeps every label', async () => {
  state.error = true;
  state.metrics = undefined;
  const { container } = renderUi(<DirectoryFigures />);
  for (const label of labels) expect(screen.getByText(label)).toBeVisible();
  expect(screen.getByText(turnoutCaption)).toBeVisible();
  expect(screen.queryByText('Top 10')).not.toBeInTheDocument();
  expect(container.textContent).not.toMatch(/\d\s*%|₳\s*\d|NaN/);
  for (const name of ['active', 'voting'])
    expect(
      within(figure(container, name)).getAllByText('—').length,
    ).toBeGreaterThan(0);
  for (const name of ['concentration', 'addresses', 'turnout'])
    expect(within(figure(container, name)).getAllByText('—')).toHaveLength(1);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Try again' }),
  ).not.toBeInTheDocument();
  await expectNoAxeViolations(container);
});

test.each([
  ['no action closed in the window', { percentage: null, actionCount: 0 }],
  ['the response has no turnout', undefined],
  ['the share is out of range', { percentage: 140, actionCount: 2 }],
])('turnout shows a dash and keeps its caption when %s', (_, turnout) => {
  const data = fixture();
  state.metrics = {
    ...data,
    drepTurnout: turnout ? { ...data.drepTurnout, ...turnout } : undefined,
  };
  const { container } = renderUi(<DirectoryFigures />);
  const scope = within(figure(container, 'turnout'));
  expect(scope.getByText('—')).toBeVisible();
  expect(scope.getByText(turnoutCaption)).toBeVisible();
  expect(scope.queryByText(/%/)).not.toBeInTheDocument();
});

test('a malformed concentration share is a dash, never a wrong bar', () => {
  state.metrics = {
    ...fixture(),
    votingPowerConcentration: {
      top10: Number.NaN,
      top25: -4,
      top50: 250,
      top100: 100,
    },
  };
  const { container } = renderUi(<DirectoryFigures />);
  const scope = within(figure(container, 'concentration'));
  expect(scope.getAllByText('—')).toHaveLength(3);
  expect(scope.getByText('100%')).toBeVisible();
  expect(
    [
      ...container.querySelectorAll<HTMLElement>('[data-concentration-bar]'),
    ].map((bar) => bar.style.width),
  ).toEqual(['0%', '0%', '0%', '100%']);
});

test('bars are hidden from assistive technology and sized from the data', () => {
  const { container } = renderUi(<DirectoryFigures />);
  const bars = [
    ...container.querySelectorAll<HTMLElement>(
      '[data-concentration-bar], [data-voting-segment]',
    ),
  ];
  expect(bars).toHaveLength(7);
  for (const bar of bars) {
    expect(bar.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(bar).toBeEmptyDOMElement();
  }
  expect(
    [
      ...container.querySelectorAll<HTMLElement>('[data-concentration-bar]'),
    ].map((bar) => bar.style.width),
  ).toEqual(['38.4%', '56.2%', '71.6%', '86.9%']);
  expect(
    container.querySelector('[data-voting-segment]')?.closest('[aria-hidden]'),
  ).toHaveAttribute('aria-hidden', 'true');
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
});

test('the first two figures are the components the home page uses', () => {
  const directory = renderUi(<DirectoryFigures />);
  const names = (container: HTMLElement) =>
    [...container.querySelectorAll<HTMLElement>('[data-shared-figure]')].map(
      (node) => node.dataset.sharedFigure,
    );
  expect(names(directory.container)).toEqual(['active', 'voting']);
  expect(
    figure(directory.container, 'active').querySelector(
      '[data-shared-figure="active"]',
    ),
  ).not.toBeNull();
  expect(
    figure(directory.container, 'voting').querySelector(
      '[data-shared-figure="voting"]',
    ),
  ).not.toBeNull();
  directory.unmount();
  const home = renderUi(<GovernanceOutlook />);
  expect(names(home.container)).toEqual(['active', 'voting']);
});

test('states the source, the epoch and the update age, and leaves the stale variant out', () => {
  const { container, unmount } = renderUi(<DirectoryFigures />);
  expect(screen.getByText('Source: Cardano')).toBeVisible();
  expect(screen.getByText(/Epoch 594/)).toBeVisible();
  expect(container.querySelector('time')).toHaveTextContent(
    new Intl.DateTimeFormat('en', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(
      new Date((state.metrics as ReturnType<typeof fixture>).updatedAt),
    ),
  );
  expect(container.querySelector('time')).toHaveAttribute(
    'datetime',
    (state.metrics as ReturnType<typeof fixture>).updatedAt,
  );
  unmount();
  state.metrics = { ...fixture(), epoch: 590 };
  renderUi(<DirectoryFigures />);
  expect(screen.getByText(/Epoch 590/)).toBeVisible();
  expect(screen.queryByText('Data may be stale')).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Check again' }),
  ).not.toBeInTheDocument();
});

test('while loading it announces once, keeps the labels and holds the update line back', async () => {
  state.loading = true;
  state.metrics = undefined;
  const { container } = renderUi(<DirectoryFigures />);
  expect(screen.getByRole('status')).toHaveTextContent(
    'Loading governance figures…',
  );
  expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
  for (const label of labels) expect(screen.getByText(label)).toBeVisible();
  const concentration = within(figure(container, 'concentration'));
  expect(
    concentration.getAllByRole('term').map((term) => term.textContent),
  ).toEqual(['Top 10', 'Top 25', 'Top 50', 'Top 100']);
  expect(container.textContent).not.toMatch(/—|Epoch/);
  expect(screen.getByText('Source: Cardano')).toBeVisible();
  await expectNoAxeViolations(container);
});

test('is accessible with data and agents can open the folded figures by name', async () => {
  const { container } = renderUi(<DirectoryFigures />);
  await expectNoAxeViolations(container);
  const agent = createAgent();
  await act(async () => {
    const result = await agent.act({
      steps: [{ ref: 'Show all figures', action: 'press' }],
    });
    expect(result, JSON.stringify(result)).toMatchObject({ ok: true });
  });
  expect(
    screen.getByRole('button', { name: 'Show fewer figures' }),
  ).toHaveAttribute('aria-expanded', 'true');
  await expectNoAxeViolations(container);
});
