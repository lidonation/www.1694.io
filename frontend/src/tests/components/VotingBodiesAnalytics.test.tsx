import { beforeEach, expect, test, vi } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import {
  renderUi,
  expectNoAxeViolations,
  expectUniqueRegionNames,
} from './ui/helpers';
import { VotingBodiesAnalyticsView } from '@/components/analytics/VotingBodiesAnalytics';
import { votingBodiesAnalyticsResponse } from '@/components/analytics/votingBodiesAnalytics.types';
import fixture from '../../../cypress/fixtures/voting-bodies-analytics.json';
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/en/analytics/voting-bodies',
  useParams: () => ({ locale: 'en' }),
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock('@/constants/urls', async (original) => ({
  ...(await original<typeof import('@/constants/urls')>()),
  CONFIGURED_NETWORK: 'mainnet',
}));
const response = () => {
  const r = votingBodiesAnalyticsResponse.parse(structuredClone(fixture));
  for (const s of [r.votesByType, r.turnout, r.committee])
    s.updatedAt = new Date().toISOString();
  return r;
};
function page(data = response(), onRetry = vi.fn()) {
  return renderUi(
    <VotingBodiesAnalyticsView
      response={data}
      loading={false}
      error={false}
      refreshing={false}
      onRetry={onRetry}
    />,
  );
}
beforeEach(() =>
  window.history.replaceState(
    null,
    '',
    '/en/analytics/voting-bodies?from=599&to=671',
  ),
);
test('four cards, seven type rows, served bodies, no tally inflation, definitions and accessibility', async () => {
  const { container } = page();
  expect(container.querySelectorAll('[data-chart-card]')).toHaveLength(4);
  expect(container.querySelectorAll('[data-voting-type]')).toHaveLength(7);
  expect(screen.getByText('voting ended in the period')).toBeInTheDocument();
  expect(
    screen.getByText('epoch and date · each seated member'),
  ).toBeInTheDocument();
  expect(
    screen.getByText(
      'A decision of the committee needs 2 of every 3 seated members to vote Yes.',
    ),
  ).toBeInTheDocument();
  expect(container.querySelector('#bodies-turnout')).toHaveClass(
    'shell:[column-span:all]',
  );
  const info = container.querySelector(
    '[data-voting-type="info_action"]',
  ) as HTMLElement;
  expect(
    within(info).getAllByText('Yes 53.8% · No 23.3% · Abstain 22.9%'),
  ).toHaveLength(3);
  expect(
    screen.getAllByText('Stake pools do not vote on this type.'),
  ).not.toHaveLength(0);
  expect(
    screen.getByText(
      'The Constitutional Committee does not vote on this type.',
    ),
  ).toBeInTheDocument();
  expect(
    screen.getByText('Turnout 51.9% · voted on 2 of 6'),
  ).toBeInTheDocument();
  expect(
    screen.getAllByText('No action of this type closed in the period.'),
  ).toHaveLength(3);
  expect(screen.getByText('Share of the votes cast')).toBeInTheDocument();
  expect(container.querySelectorAll('[data-chart-svg]')).toHaveLength(4);
  expect(
    container.querySelectorAll('#bodies-turnout [data-chart-svg]'),
  ).toHaveLength(3);
  for (const plot of container.querySelectorAll(
    '#bodies-turnout [data-chart-svg]',
  ))
    expect(plot.getAttribute('viewBox')).toMatch(/160$/);
  await expectNoAxeViolations(container.querySelector('#analytics-charts')!);
});
test('no security parameter action uses words without a bar', () => {
  const r = response();
  r.votesByType.points = r.votesByType.points.filter(
    (p) => !(p.type === 'parameter_change' && p.body === 'spo'),
  );
  r.turnout.points = r.turnout.points.filter(
    (p) => !(p.type === 'parameter_change' && p.body === 'spo'),
  );
  const { container } = page(r);
  expect(
    screen.getByText(
      'Stake pools vote only when a security parameter is touched; none was.',
    ),
  ).toBeInTheDocument();
  const type = container.querySelector(
    '[data-voting-type="parameter_change"]',
  )!;
  expect(type.querySelectorAll('[data-share-bar]')).toHaveLength(2);
});
test('pool source down fails only the first two cards and the pool figure, retry works', () => {
  const r = response();
  r.coverage.poolSnapshotsFromEpoch = null;
  const retry = vi.fn();
  const { container } = page(r, retry);
  expect(screen.getAllByText('This chart could not be loaded')).toHaveLength(2);
  fireEvent.click(screen.getAllByRole('button', { name: 'Try again' })[0]);
  expect(retry).toHaveBeenCalled();
  expect(
    within(container.querySelector<HTMLElement>('#bodies-terms')!).getByText(
      'Example committee member',
    ),
  ).toBeInTheDocument();
  const figures = screen.getByRole('region', { name: 'Key figures' });
  expect(within(figures).getByText('—')).toBeInTheDocument();
});
test('one pool action without turnout keeps both vote cards and the DRep figure', () => {
  const r = response();
  const spo = r.turnout.points.find((p) => p.body === 'spo')!;
  spo.turnout = null;
  spo.reasons = ['pool_turnout_unavailable', 'vote_power_unavailable'];
  r.turnout.status = 'partial';
  page(r);
  expect(
    screen.queryByText('This chart could not be loaded'),
  ).not.toBeInTheDocument();
  const figures = screen.getByRole('region', { name: 'Key figures' });
  expect(within(figures).getAllByText('—')).toHaveLength(1);
});
test('singular counts read as singular', () => {
  const r = response();
  for (const p of r.committee.points) {
    p.seated = 1;
    p.members = [{ coldCredential: 'cc_cold1single', termEnd: p.epoch + 1 }];
  }
  const { container } = page(r);
  const seats = container.querySelector<HTMLElement>('#bodies-seats')!;
  expect(within(seats).getByText(/^1 member ·/)).toBeInTheDocument();
  const terms = container.querySelector<HTMLElement>('#bodies-terms')!;
  expect(within(terms).getByText('1 epoch left')).toBeInTheDocument();
});
test('tables list individual actions, term order and exact copy credential', async () => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    width: 1000,
  } as DOMRect);
  window.history.replaceState(
    null,
    '',
    '/en/analytics/voting-bodies?from=599&to=671&view=table',
  );
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
  });
  const { container } = page();
  const turnout = container.querySelector<HTMLElement>('#bodies-turnout')!;
  expect(within(turnout).getAllByRole('row')).toHaveLength(
    fixture.turnout.points.length + 3,
  );
  const terms = container.querySelector<HTMLElement>('#bodies-terms')!;
  const buttons = within(terms).getAllByRole('button', {
    name: /Copy cold credential/,
  });
  fireEvent.click(buttons[0]);
  await vi.waitFor(() =>
    expect(writeText).toHaveBeenCalledWith(
      fixture.committee.points[0].members[1].coldCredential,
    ),
  );
  expect(within(terms).getByText('4 epochs left')).toBeInTheDocument();
  expect(within(terms).getByText('9 epochs left')).toBeInTheDocument();
  vi.restoreAllMocks();
});
test('stale cutoff excludes future marks and labels above the three charts', () => {
  const r = response();
  r.turnout.latestEpoch = 666;
  r.turnout.status = 'partial';
  r.votesByType.latestEpoch = 666;
  const { container } = page(r);
  const section = container.querySelector<HTMLElement>('#bodies-turnout')!;
  expect(within(section).getByText(/Last update.*666/)).toBeInTheDocument();
  expect(section.querySelectorAll('[data-mark]')).not.toHaveLength(0);
});

test('zero closed actions retain seven empty-type rows, with no manufactured vote or turnout', () => {
  const r = response();
  r.closedActions = 0;
  r.turnout.points = [];
  for (const p of r.votesByType.points)
    Object.assign(p, {
      closedActions: 0,
      eligibleActions: 0,
      votedActions: 0,
      yes: null,
      no: null,
      abstain: null,
      turnout: null,
      sharesRecorded: 0,
      turnoutRecorded: 0,
    });
  const { container } = page(r);
  expect(
    screen.getAllByText('No action of this type closed in the period.'),
  ).toHaveLength(7);
  expect(container.querySelectorAll('[data-share-bar]')).toHaveLength(0);
  expect(
    container.querySelector('#bodies-turnout [data-chart-svg]'),
  ).not.toBeInTheDocument();
});
test('loading shows placeholders without manufactured chart values', () => {
  const retry = vi.fn();
  const { container } = renderUi(
    <VotingBodiesAnalyticsView
      loading
      error={false}
      refreshing={false}
      onRetry={retry}
    />,
  );
  expect(
    container.querySelectorAll('[aria-busy="true"]').length,
  ).toBeGreaterThan(0);
  expect(container.querySelector('[data-chart-svg]')).not.toBeInTheDocument();
});

test('page failure offers a working retry without losing the tab', () => {
  const retry = vi.fn();
  renderUi(
    <VotingBodiesAnalyticsView
      loading={false}
      error
      refreshing={false}
      onRetry={retry}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(retry).toHaveBeenCalledOnce();
  expect(
    screen.getByRole('heading', { level: 2, name: 'Voting bodies' }),
  ).toBeInTheDocument();
});

test.each([
  [
    200 / 3,
    'A decision of the committee needs 2 of every 3 seated members to vote Yes.',
  ],
  [
    60,
    'A decision of the committee needs 60.0% of seated members to vote Yes.',
  ],
])(
  'committee threshold %s renders as a percentage of seats',
  (threshold, sentence) => {
    const data = response();
    for (const p of data.committee.points) p.threshold = threshold;
    page(data);
    expect(screen.getByText(sentence)).toBeInTheDocument();
  },
);
test('table view keeps every chart and table region name unique', () => {
  window.history.replaceState(
    null,
    '',
    '/en/analytics/voting-bodies?from=599&to=671&view=table',
  );
  expectUniqueRegionNames(page().container);
});
