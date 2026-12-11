import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import en from '../../../messages/en.json';
import snapshot from '../../../cypress/fixtures/governance-outlook.json';
import { AnalyticsFrame } from '@/components/analytics/AnalyticsFrame';
import type { AnalyticsData } from '@/components/analytics/analytics.types';
import { analyticsCalendar } from '@/lib/analyticsEpochs';

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  usePathname: () => '/en/analytics',
  useParams: () => ({ locale: 'en' }),
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: vi.fn() }),
}));

const now = new Date('2026-12-02T20:00:00Z');
const ready: AnalyticsData = {
  status: 'ready',
  metrics: {
    ...snapshot,
    epoch: 671,
    chainEpoch: 671,
    updatedAt: now.toISOString(),
  },
  currentEpoch: 671,
};
const chart = {
  id: 'balance',
  title: 'Treasury balance',
  unit: 'ada per epoch',
  source: 'Chain archive',
  firstEpoch: 209,
  render: vi.fn(({ view, lastUpdatedEpoch }) => (
    <p>
      {view} through {lastUpdatedEpoch}
    </p>
  )),
};
beforeEach(() => {
  window.history.replaceState(null, '', '/en/analytics');
  chart.render.mockClear();
});

function frame(data: AnalyticsData = ready) {
  const retry = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC" now={now}>
      <AnalyticsFrame
        tabs={['treasury', 'dreps']}
        calendar={analyticsCalendar.mainnet}
        data={data}
        onRetry={retry}
        refreshing={false}
        content={{
          charts: [
            chart,
            { ...chart, id: 'fees', title: 'Fees', source: 'Other source' },
          ],
          figures: [
            { label: 'Balance', value: '42 ada', source: 'Chain archive' },
          ],
          definitions: [
            { term: 'Treasury', description: 'Funds held by the chain.' },
          ],
        }}
      />
    </NextIntlClientProvider>,
  );
  return retry;
}

test('links to built tabs and keeps epochs, view and locale on the destination', () => {
  window.history.replaceState(
    null,
    '',
    '/en/analytics?from=599&to=671&view=table',
  );
  frame();
  const tabs = screen
    .getAllByRole('navigation', { name: 'Analytics sections' })
    .flatMap((nav) => within(nav).queryAllByRole('link'));
  expect(tabs).toHaveLength(2);
  expect(tabs[0]).toHaveAttribute('aria-current', 'page');
  expect(tabs[1]).toHaveAttribute(
    'href',
    '/en/analytics/dreps?from=599&to=671&view=table',
  );
  expect(screen.getByRole('button', { name: 'Tables' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(
    screen.getByRole('link', { name: 'Treasury balance' }),
  ).toHaveAttribute('href', '#balance');
  expect(
    screen.getByRole('heading', { name: 'Definitions' }),
  ).toBeInTheDocument();
});

test('chart layout packs cards in columns while keeping the lead chart full width', () => {
  frame();
  const lead = screen.getByRole('region', { name: 'Treasury balance' });
  const next = screen.getByRole('region', { name: 'Fees' });
  expect(lead.parentElement).toHaveClass('shell:columns-2');
  expect(lead).toHaveClass('shell:[column-span:all]', 'break-inside-avoid');
  expect(next).toHaveClass('break-inside-avoid', 'mb-space-5');
  expect(next).not.toHaveClass('shell:[column-span:all]');
});

test('loading keeps scope controls and labelled chart placeholders', () => {
  const first = frame({ status: 'loading' });
  expect(
    screen.getByRole('heading', { name: 'Analytics' }),
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Period/ })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Charts' })).toBeEnabled();
  expect(screen.getByText('Loading Treasury balance…')).toBeInTheDocument();
  expect(first).not.toHaveBeenCalled();
});

test('a total failure has no source or controls and can be retried', () => {
  const retry = frame({ status: 'error' });
  expect(
    screen.getByRole('heading', { name: 'We could not load Analytics' }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Charts' }),
  ).not.toBeInTheDocument();
  expect(screen.queryByText('Source: Cardano')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(retry).toHaveBeenCalledOnce();
});

test('stale provenance caps remaining chart data and the partial failure does not turn into zero', () => {
  const retry = frame({
    ...ready,
    metrics: { ...ready.metrics, epoch: 669 },
    unavailableSources: ['Chain archive'],
  });
  expect(screen.getByText('Data may be stale')).toBeInTheDocument();
  expect(
    screen.queryByText('Some figures could not be loaded'),
  ).not.toBeInTheDocument();
  expect(
    screen.getByText('This chart could not be loaded'),
  ).toBeInTheDocument();
  expect(screen.getByText('—')).toBeInTheDocument();
  expect(chart.render).toHaveBeenCalledExactlyOnceWith({
    view: 'chart',
    period: { from: 599, to: 671 },
    lastUpdatedEpoch: 669,
  });
  fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
  expect(retry).toHaveBeenCalledOnce();
});

test('an early period offers a recorded range and keeps the selected view', () => {
  window.history.replaceState(
    null,
    '',
    '/en/analytics?from=100&to=200&view=table',
  );
  frame();
  expect(screen.getAllByText('No data for these epochs')).toHaveLength(2);
  expect(chart.render).not.toHaveBeenCalled();
  fireEvent.click(
    screen.getAllByRole('button', { name: 'Show from epoch 209' })[0]!,
  );
  expect(window.location.search).toBe('?from=209&to=671&view=table');
});

test('period presets name their epoch counts and only call 73 epochs a year on mainnet', () => {
  frame();
  fireEvent.click(screen.getByRole('button', { name: /^Period:/ }));
  expect(
    screen.getByRole('button', { name: 'Last 30 epochs' }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Last 73 epochs (about a year)' }),
  ).toHaveAttribute('aria-pressed', 'true');
  cleanup();
  render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC" now={now}>
      <AnalyticsFrame
        tabs={['treasury']}
        calendar={analyticsCalendar.preview}
        data={ready}
        onRetry={vi.fn()}
        refreshing={false}
      />
    </NextIntlClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: /^Period:/ }));
  expect(
    screen.getByRole('button', { name: 'Last 73 epochs' }),
  ).toBeInTheDocument();
});
