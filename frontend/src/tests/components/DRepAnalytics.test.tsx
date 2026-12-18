import { beforeEach, expect, test, vi } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { renderUi, expectUniqueRegionNames } from './ui/helpers';
import { DRepAnalyticsView } from '@/components/analytics/DRepAnalytics';
import { DRepPopulationControl } from '@/components/analytics/DRepPopulation';
import type { DRepPopulationMode } from '@/components/analytics/drepAnalytics.types';
import { DirectoryFigures } from '@/components/directory/DirectoryFigures';
import snapshot from '../../../cypress/fixtures/governance-outlook.json';
import {
  drepAnalyticsResponse,
  type DRepAnalyticsResponse,
} from '@/components/analytics/drepAnalytics.types';

vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/en/analytics/dreps',
  useParams: () => ({ locale: 'en' }),
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: vi.fn() }),
}));
const metrics = {
  ...snapshot,
  chainEpoch: 671,
  epoch: 671,
  updatedAt: new Date().toISOString(),
  totalActiveDReps: 812,
  totalRegisteredDReps: 1204,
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
    windowEpochs: 6 as const,
    denominator: 'epoch_snapshot' as const,
    voteCount: 0,
    storedPowerVoteCount: 0,
    missingPowerVoteCount: 0,
  },
};
vi.mock('@/hooks/useGetMetricsQuery', () => ({
  useGetMetricsQuery: () => ({
    metrics,
    isMetricsLoading: false,
    isMetricsError: false,
  }),
}));
function series<T>(points: T[], from = 508) {
  return {
    source: 'Chain snapshots',
    status: 'complete' as const,
    onRecordFromEpoch: from,
    latestEpoch: 671,
    updatedAt: metrics.updatedAt,
    points,
  };
}
export function fixture(): DRepAnalyticsResponse {
  return {
    period: { from: 599, to: 671 },
    chainEpoch: 671,
    votingPower: series([
      {
        epoch: 671,
        delegatedToDReps: '5210000000000000',
        alwaysAbstain: '4380000000000000',
        alwaysNoConfidence: '212460000000000',
        total: '9802460000000000',
      },
    ]),
    concentration: series([
      { epoch: 671, ...metrics.votingPowerConcentration },
    ]),
    activeDReps: series([{ epoch: 671, count: 812 }], 640),
    registeredDReps: series([{ epoch: 671, count: 1204 }]),
    delegatingAddresses: series([{ epoch: 671, count: 1312044 }], 640),
    turnout: {
      ...series([
        {
          actionId: 'a'.repeat(64) + '#0',
          closedEpoch: 670,
          percentage: 40,
          denominator: 'epoch_snapshot' as const,
        },
        {
          actionId: 'b'.repeat(64) + '#0',
          closedEpoch: 670,
          percentage: 0,
          denominator: 'epoch_snapshot' as const,
        },
      ]),
      rollingAverage: [
        {
          epoch: 671,
          percentage: 64.2,
          actionCount: 9,
          windowEpochs: 6,
          denominator: 'epoch_snapshot',
        },
      ],
    },
  };
}
beforeEach(() =>
  window.history.replaceState(null, '', '/en/analytics/dreps?from=599&to=671'),
);
function page(response = fixture(), mode: DRepPopulationMode = 'compare') {
  return renderUi(
    <DRepAnalyticsView
      mode={mode}
      scopeControl={<DRepPopulationControl mode={mode} onChange={vi.fn()} />}
      response={response}
      period={response.period}
      loading={false}
      error={false}
      refreshing={false}
      onRetry={vi.fn()}
    />,
  );
}
test.each(['active', 'registered'] as const)(
  'filters the count line for %s and retains the paired activity rate',
  (mode) => {
    const { container } = page(fixture(), mode);
    expect(container.querySelectorAll('#drep-counts [data-line]')).toHaveLength(
      1,
    );
    expect(container.querySelector('#drep-activity-rate')).toHaveTextContent(
      '67.44%',
    );
    const figures = within(screen.getByRole('region', { name: 'Key figures' }));
    expect(
      figures.getByText(mode === 'active' ? '812' : '1,204'),
    ).toBeInTheDocument();
    expect(figures.queryByText('812 / 1,204')).not.toBeInTheDocument();
  },
);
test('missing registered history never inherits active turnout warnings or power', () => {
  const response = fixture();
  response.turnout.points[0].denominator = 'current';
  const { container } = page(response, 'registered');
  expect(screen.queryByText(/Some turnout figures use current/)).toBeNull();
  expect(container.querySelector('#drep-voting-power')).toHaveTextContent(
    'Historical data is unavailable for this cohort',
  );
});

test('the activity rate card describes its own unit rather than repeating its title', () => {
  const { container } = page();
  expect(container.querySelector('#drep-activity-rate')).toHaveTextContent(
    'Active DReps as a percentage of registered DReps at the start of each epoch',
  );
});
test('six cards have sources, sentences, directory labels and four last-epoch figures', () => {
  const { container } = page();
  expect(container.querySelectorAll('[data-chart-card]')).toHaveLength(6);
  const figures = screen.getByRole('region', { name: 'Key figures' });
  expect(within(figures).getByText('812 / 1,204')).toBeInTheDocument();
  expect(within(figures).getByText('38%')).toBeInTheDocument();
  expect(within(figures).getByText('64%')).toBeInTheDocument();
  expect(
    container.querySelectorAll('[data-chart-card] p[id$="sentence"]'),
  ).toHaveLength(6);
  expect(screen.getAllByText(/Source: Chain snapshots/)).toHaveLength(6);
});
test('the scope selector precedes the chart/table toggle and all chart cards use masonry', () => {
  const { container } = page();
  const selector = screen.getByRole('radiogroup', { name: 'DRep cohort' });
  const toggle = screen.getByRole('button', { name: 'Tables' });
  expect(selector.closest('[data-analytics-controls]')).toBe(
    toggle.closest('[data-analytics-controls]'),
  );
  expect(
    selector.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  const chartList = container.querySelector('#drep-counts')?.parentElement;
  expect(chartList).toHaveClass('shell:columns-2');
  expect(chartList?.children).toHaveLength(6);
});
test('one cohort selector updates voting power, addresses, concentration and turnout', () => {
  const response = fixture();
  response.registeredStake = series([
    { epoch: 671, lovelace: '6000000000000000' },
  ]);
  response.registeredTurnout = {
    ...response.turnout,
    points: response.turnout.points.map((point) => ({
      ...point,
      percentage: 50,
    })),
    rollingAverage: response.turnout.rollingAverage.map((point) => ({
      ...point,
      percentage: 50,
    })),
  };
  const active = {
    count: 812,
    delegatedLovelace: '0',
    meanLovelace: null,
    medianLovelace: null,
    zeroStake: 0,
    delegatingAddresses: 972,
    everVoted: 0,
    everVotedPercent: null,
    concentration: metrics.votingPowerConcentration,
  };
  const cohortSnapshot = {
    population: 'compare' as const,
    chainEpoch: 671,
    votingPowerEpoch: 671,
    updatedAt: metrics.updatedAt,
    populations: {
      active,
      registered: {
        ...active,
        count: 1204,
        delegatingAddresses: 1040,
        concentration: { ...active.concentration, top10: 32 },
      },
    },
    inactive: { count: 392, delegatedLovelace: '0', delegatingAddresses: 68 },
    retired: { count: 25 },
  };
  function Page() {
    const [mode, setMode] = useState<DRepPopulationMode>('active');
    return (
      <DRepAnalyticsView
        mode={mode}
        cohortSnapshot={cohortSnapshot}
        scopeControl={<DRepPopulationControl mode={mode} onChange={setMode} />}
        response={response}
        period={response.period}
        loading={false}
        error={false}
        refreshing={false}
        onRetry={vi.fn()}
      />
    );
  }
  const { container } = renderUi(<Page />);
  const group = within(screen.getByRole('radiogroup', { name: 'DRep cohort' }));
  const chart = (id: string) => container.querySelector(`#drep-${id}`);
  const activeRadio = group.getByRole('radio', {
    name: 'Active',
    checked: true,
  });
  expect(chart('addresses')).toHaveTextContent('972');
  expect(chart('concentration')).toHaveTextContent('38.4%');
  expect(chart('turnout')).toHaveTextContent('64%');
  activeRadio.focus();
  fireEvent.keyDown(activeRadio, { key: 'ArrowRight' });
  expect(
    group.getByRole('radio', { name: 'Registered', checked: true }),
  ).toBeVisible();
  expect(chart('voting-power')).toHaveTextContent('Delegated ADA');
  expect(chart('addresses')).toHaveTextContent('1,040');
  expect(chart('concentration')).toHaveTextContent('32%');
  expect(chart('turnout')).toHaveTextContent('50%');
  // The stake epoch still falls in the period, but membership is newer.
  cohortSnapshot.chainEpoch = 672;
  fireEvent.click(activeRadio);
  fireEvent.click(group.getByRole('radio', { name: 'Registered' }));
  expect(chart('concentration')).toHaveTextContent('no data for this chart');
  expect(chart('addresses')).toHaveTextContent('no data for this chart');
  cohortSnapshot.chainEpoch = 671;
  fireEvent.click(group.getByRole('radio', { name: 'Retired' }));
  expect(chart('counts')).toHaveTextContent('25');
  expect(chart('activity-rate')).toBeNull();
  expect(chart('counts')).not.toHaveTextContent('Active DReps can vote');
  expect(chart('voting-power')).toHaveTextContent(/₳\s*0/);
  expect(chart('concentration')).toHaveTextContent('Not applicable');
  expect(chart('turnout')).toHaveTextContent('Not applicable');
  expect(chart('addresses')).toHaveTextContent(
    'not addresses still pointing to retired DReps',
  );
});
test('comparison retains both counts but uses only active delegated stake as voting power', () => {
  const { container } = page();
  renderUi(<DirectoryFigures />);
  const text =
    container.querySelector('#analytics-figures')!.parentElement!.textContent!;
  for (const value of ['812 / 1,204', '₳ 5.21B', '38%', '64%'])
    expect(text).toContain(value);
  expect(screen.getAllByText('812 / 1,204')).toHaveLength(2);
  expect(screen.getAllByText(/₳\s9\.8B/)).toHaveLength(1);
  expect(
    screen.getByText(
      /Voting power, concentration and turnout history cover Active DReps only/,
    ),
  ).toBeInTheDocument();
});
test('partial histories shade the missing interval without suppressing the registered line', () => {
  const { container } = page();
  expect(
    screen.getAllByText(/Not on record before epoch 640/).length,
  ).toBeGreaterThanOrEqual(2);
  expect(
    container.querySelector('#drep-addresses [data-unrecorded]'),
  ).toBeInTheDocument();
  expect(container.querySelectorAll('#drep-counts [data-line]')).toHaveLength(
    2,
  );
});
test('period before governance shows no-data recovery on every card', () => {
  const response = fixture();
  response.period = { from: 435, to: 507 };
  window.history.replaceState(null, '', '/en/analytics/dreps?from=435&to=507');
  page(response);
  expect(
    screen.getAllByRole('heading', { name: 'No data for these epochs' }),
  ).toHaveLength(6);
  expect(
    screen.getAllByRole('button', { name: /Show from epoch/ }),
  ).toHaveLength(6);
});
test('historical key figures never silently fall back to current metrics', () => {
  const response = fixture();
  response.period = { from: 599, to: 650 };
  window.history.replaceState(null, '', '/en/analytics/dreps?from=599&to=650');
  page(response);
  const section = screen.getByRole('region', { name: 'Key figures' });
  expect(within(section).queryByText('812 / 1,204')).not.toBeInTheDocument();
  expect(within(section).getAllByText('—')).toHaveLength(4);
});
test('turnout distinguishes the selected period from an empty six-epoch window', () => {
  const response = fixture();
  for (const point of response.turnout.points) point.closedEpoch = 665;
  response.turnout.rollingAverage[0] = {
    epoch: 671,
    percentage: null,
    actionCount: 0,
    windowEpochs: 6,
    denominator: 'unavailable',
  };
  const { container } = page(response);
  const chart = within(container.querySelector<HTMLElement>('#drep-turnout')!);
  expect(
    chart.getByText(/Average DRep turnout for the selected period: 20%/),
  ).toBeInTheDocument();
  expect(
    chart.getByText(/No governance actions closed in the last 6 epochs/),
  ).toBeInTheDocument();
  const figures = screen.getByRole('region', { name: 'Key figures' });
  expect(
    within(figures).getByText(
      'No governance actions closed in the last 6 epochs.',
    ),
  ).toBeInTheDocument();
});
test('labels the last measured six-epoch window, including zero', () => {
  const response = fixture();
  const point = response.turnout.rollingAverage[0];
  response.turnout.rollingAverage = [
    { ...point, epoch: 669, percentage: 40 },
    { ...point, epoch: 670, percentage: 0 },
    { ...point, percentage: null, actionCount: 0, denominator: 'unavailable' },
  ];
  page(response);
  const figures = within(screen.getByRole('region', { name: 'Key figures' }));
  expect(figures.getByText('0%')).toBeInTheDocument();
  expect(
    figures.getByText(/Last six-epoch average: epoch 670/),
  ).toBeInTheDocument();
});

test('disabled address history explains why retry is not offered', () => {
  const response = fixture();
  const { container } = page(
    drepAnalyticsResponse.parse({
      ...response,
      delegatingAddresses: {
        ...response.delegatingAddresses,
        status: 'unavailable',
        reason: 'delegation_count_disabled',
        points: [],
      },
    }),
  );
  const chart = within(
    container.querySelector<HTMLElement>('#drep-addresses')!,
  );
  expect(chart.getByText(/Address history is not enabled/)).toBeInTheDocument();
  expect(chart.queryByText('Try again')).not.toBeInTheDocument();
});

test('missing action turnout is not averaged as zero or silently excluded', () => {
  const response = fixture();
  response.turnout.status = 'partial';
  response.turnout.points[0].percentage = null;
  response.turnout.rollingAverage[0].percentage = null;
  const { container } = page(response);
  const chart = within(container.querySelector<HTMLElement>('#drep-turnout')!);
  expect(
    chart.getByText(
      /Average DRep turnout for the selected period is unavailable/,
    ),
  ).toBeInTheDocument();
  expect(
    chart.getByText(/The last 6 epochs’ average is unavailable/),
  ).toBeInTheDocument();
  expect(
    chart.queryByText(/No governance actions closed in the last 6 epochs/),
  ).not.toBeInTheDocument();
});
test('turnout table lists linked actions at their closing epoch, including a real zero', () => {
  window.history.replaceState(
    null,
    '',
    '/en/analytics/dreps?from=599&to=671&view=table',
  );
  const { container } = page();
  const table = within(
    container.querySelector('#drep-turnout') as HTMLElement,
  ).getByRole('table');
  expect(
    within(table).getByRole('columnheader', { name: 'Governance action' }),
  ).toBeInTheDocument();
  expect(within(table).getAllByRole('link')).toHaveLength(2);
  expect(within(table).getAllByText('670')).toHaveLength(2);
  expect(within(table).getByText('0%')).toBeInTheDocument();
  expect(within(table).queryByText('671')).not.toBeInTheDocument();
  expect(within(table).getAllByRole('link')[0].getAttribute('href')).toMatch(
    /cardano-governance-actions\/gov_action/,
  );
});
test('one failed source leaves other cards available', () => {
  const response = fixture();
  response.concentration.status = 'unavailable';
  response.concentration.points = [];
  const { container } = page(response);
  expect(
    within(
      container.querySelector('#drep-concentration') as HTMLElement,
    ).getByText('This chart could not be loaded'),
  ).toBeInTheDocument();
  expect(container.querySelectorAll('[data-chart-svg]')).toHaveLength(5);
});

test('the page provenance comes from history rather than a separate current metrics read', () => {
  const response = fixture();
  for (const series of [
    response.votingPower,
    response.concentration,
    response.activeDReps,
    response.registeredDReps,
    response.delegatingAddresses,
    response.turnout,
  ])
    series.latestEpoch = 669;
  page(response);
  expect(screen.getAllByText(/669/).length).toBeGreaterThan(0);
});

test('key figures read the period the API served when the address asks past the chain', () => {
  const response = fixture();
  window.history.replaceState(null, '', '/en/analytics/dreps?from=599&to=700');
  renderUi(
    <DRepAnalyticsView
      response={response}
      period={{ from: 599, to: 700 }}
      loading={false}
      error={false}
      refreshing={false}
      onRetry={vi.fn()}
    />,
  );
  const figures = screen.getByRole('region', { name: 'Key figures' });
  expect(within(figures).getByText('812 / 1,204')).toBeInTheDocument();
  expect(within(figures).getByText('64%')).toBeInTheDocument();
});

test('the counts card leaves an unknown update epoch unknown rather than epoch 0', () => {
  const response = fixture();
  response.activeDReps.latestEpoch = null;
  response.registeredDReps.latestEpoch = null;
  const { container } = page(response);
  const card = container.querySelector('#drep-counts') as HTMLElement;
  expect(card.textContent).toContain('Updated in epoch —');
  expect(card.textContent).not.toContain('Updated in epoch 0');
});
test('table view keeps every chart and table region name unique', () => {
  window.history.replaceState(
    null,
    '',
    '/en/analytics/dreps?from=599&to=671&view=table',
  );
  expectUniqueRegionNames(page().container);
});
