vi.mock('@/hooks/useGetMetricsQuery', () => ({
  useGetMetricsQuery: () => ({
    metrics: { votingPower: { total: 1000000000 } },
  }),
}));
import { beforeEach, expect, test, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import en from '../../../messages/en.json';
import DRepsTable, {
  type DirectoryDRep,
} from '@/components/molecules/DRepsTable';
import { expectNoAxeViolations } from './ui/helpers';
import { hasUnavailableNames } from '@/lib/directoryStates';
import { isMetricsStale } from '@/lib/metricsFreshness';

const query = vi.hoisted(() => ({
  DReps: undefined as ReturnType<typeof response> | undefined,
  isDRepsLoading: false,
  isDRepsFetching: false,
  isError: false,
  refetchDReps: vi.fn(),
}));
const nav = vi.hoisted(() => ({
  replace: vi.fn(),
  params: 's=ada&on_chain=active&page=1&sort=votes&order=asc',
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({ wallet: { isConnected: false, stakeKey: null } }),
}));
vi.mock('@/hooks/useGetAdaHolderCurrentDelegationQuery', () => ({
  useGetAdaHolderCurrentDelegationQuery: () => ({
    currentDelegation: null,
    isCurrentDelegationLoading: false,
    isCurrentDelegationError: false,
  }),
}));
vi.mock('@/hooks/useGetSingleDRepQuery', () => ({
  useGetSingleDRepQuery: () => ({ dRep: null }),
}));
vi.mock('@/hooks/useGetDRepsQuery', () => ({ useGetDRepsQuery: () => query }));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useSearchParams: () => new URLSearchParams(nav.params),
  usePathname: () => '/en/dreps/list',
  useRouter: () => ({ replace: nav.replace }),
}));
const now = new Date('2026-11-28T10:00:00Z');
const makeRows = (
  count: number,
  missing = 0,
): (DirectoryDRep & { given_name: string | null })[] =>
  Array.from({ length: count }, (_, i) => ({
    view: `drep1directorytest${i}`,
    given_name: i < missing ? 'Untrusted old name' : 'Ada',
    metadataStatus: i < missing ? 'unavailable' : 'loaded',
    metadata: {
      json_metadata: {
        body: { image: { contentUrl: 'https://example.com/picture.png' } },
      },
    },
    active: true,
    voting_power: 100,
  }));
const response = (count = 10, missing = 0) => ({
  data: makeRows(count, missing),
  totalItems: count,
  totalPages: 2,
  currentPage: 1,
  updatedAt: now.toISOString(),
  epoch: 500,
  chainEpoch: 500,
});
const view = (props = {}) => (
  <NextIntlClientProvider locale="en" messages={en} now={now} timeZone="UTC">
    <DRepsTable query="ada" page={1} {...props} />
  </NextIntlClientProvider>
);
beforeEach(() => {
  nav.params = 's=ada&on_chain=active&page=1&sort=votes&order=asc';
  Object.assign(query, {
    DReps: response(),
    isDRepsLoading: false,
    isDRepsFetching: false,
    isError: false,
  });
  vi.clearAllMocks();
});

test('first load announces loading and uses shaped, hidden placeholders', () => {
  query.DReps = undefined;
  query.isDRepsLoading = true;
  render(view());
  expect(screen.getByRole('status')).toHaveTextContent('Loading DReps…');
  expect(document.querySelectorAll('[data-skeleton]').length).toBeGreaterThan(
    24,
  );
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
});

test('page navigation retains old rows until the new server props arrive', () => {
  render(view());
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(screen.getByText('Loading page 2…')).toHaveAttribute('role', 'status');
  expect(screen.getByRole('table')).toBeInTheDocument();
  expect(nav.replace).toHaveBeenCalledWith(
    '/en/dreps/list?s=ada&on_chain=active&page=2&sort=votes&order=asc',
    { scroll: false },
  );
});

test('empty results name the query; clearing removes search/filters and resets page, preserving sort', () => {
  query.DReps = response(0);
  render(view());
  expect(
    screen.getByRole('heading', { name: 'No DReps match' }),
  ).toBeInTheDocument();
  expect(screen.getByText(/Try a different search/)).toHaveTextContent('ada');
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  expect(nav.replace).toHaveBeenCalledWith(
    '/en/dreps/list?page=1&sort=votes&order=asc',
    { scroll: false },
  );
});

test('request failure offers a refetch, never a fabricated empty success', () => {
  query.DReps = undefined;
  query.isError = true;
  render(view());
  expect(screen.getByRole('alert')).toHaveTextContent(
    'We could not load the DReps',
  );
  expect(screen.queryByText('No DReps match')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(query.refetchDReps).toHaveBeenCalledOnce();
  expect(nav.replace).not.toHaveBeenCalled();
});

test('a running retry says it is checking and cannot be repeated', () => {
  query.DReps = undefined;
  query.isError = true;
  query.isDRepsFetching = true;
  render(view());
  expect(screen.getByRole('button', { name: 'Checking…' })).toBeDisabled();
  expect(
    screen.queryByRole('button', { name: 'Try again' }),
  ).not.toBeInTheDocument();
});

test.each([
  [23, 1, false],
  [25, 1, true],
  [23, 2, true],
  [24, 1, false],
])('shared freshness at %s hours and %s epochs lag', (hours, lag, stale) => {
  expect(
    isMetricsStale(
      {
        updatedAt: new Date(
          now.getTime() - Number(hours) * 3600000,
        ).toISOString(),
        epoch: 500,
        chainEpoch: 500 + Number(lag),
      },
      now.getTime(),
    ),
  ).toBe(stale);
});

test('stale response retains rows and shows provenance and a working check action', () => {
  query.DReps!.chainEpoch = 502;
  render(view());
  expect(screen.getByRole('table')).toBeInTheDocument();
  expect(screen.getByText('Data may be stale')).toBeInTheDocument();
  expect(screen.getByText(/Epoch 500/)).toBeInTheDocument();
  expect(document.querySelector('time')).toHaveAttribute(
    'datetime',
    now.toISOString(),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
  expect(query.refetchDReps).toHaveBeenCalledOnce();
});

test('failed background refresh retains known rows but marks them as not current', () => {
  query.isError = true;
  render(view());
  expect(screen.getByRole('table')).toBeInTheDocument();
  expect(screen.getByText('Data may be stale')).toBeInTheDocument();
  expect(screen.getByText(/could not check for new data/)).toBeInTheDocument();
});

test.each([
  [10, 5, true],
  [10, 4, false],
  [7, 4, true],
  [7, 3, false],
  [0, 0, false],
  [1, 1, false],
])(
  'names warning threshold %s rows / %s unavailable',
  (count, missing, warning) => {
    query.DReps = response(Number(count), Number(missing));
    expect(hasUnavailableNames(query.DReps!.data)).toBe(warning);
    render(view());
    expect(
      screen.queryByText('Names and pictures could not be loaded') !== null,
    ).toBe(warning);
    if (missing) {
      const row = within(screen.getByRole('table')).getByTestId(
        'drep-id-drep1directorytest0',
      );
      expect(within(row).getByText('Name not loaded')).toBeInTheDocument();
      expect(
        within(row).queryByText('Untrusted old name'),
      ).not.toBeInTheDocument();
      expect(row.querySelector('img')).toBeNull();
      expect(row.querySelector('[aria-hidden="true"]')).toHaveTextContent('—');
    }
  },
);

test.each(['none', 'loaded'] as const)(
  'metadata status %s without a name stays distinct from unavailable',
  (status) => {
    query.DReps = response(2, 1);
    query.DReps!.data[1].given_name = null;
    query.DReps!.data[1].metadataStatus = status;
    render(view());
    expect(
      within(screen.getByRole('table')).getByText('No name provided'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('table')).getByText('Name not loaded'),
    ).toBeInTheDocument();
  },
);

test('an unverified name shows with its flag and no picture', () => {
  query.DReps = response(2, 0);
  Object.assign(query.DReps!.data[0], {
    given_name: 'Everstake',
    metadataStatus: 'unverified',
  });
  render(view());
  const row = within(screen.getByRole('table')).getByTestId(
    'drep-id-drep1directorytest0',
  );
  expect(within(row).getByRole('link', { name: 'Everstake' })).toBeVisible();
  expect(within(row).getByText('Unverified')).toBeInTheDocument();
  expect(row.querySelector('img')).toBeNull();
  expect(within(row).queryByText('Name not loaded')).not.toBeInTheDocument();
  expect(hasUnavailableNames(query.DReps!.data)).toBe(false);
});

test('server outage HTML immediately explains unavailability even while the browser retries', () => {
  query.DReps = undefined;
  query.isDRepsLoading = true;
  query.isDRepsFetching = true;
  render(view({ serverUnavailable: true }));
  expect(screen.getByRole('alert')).toHaveTextContent(
    'We could not load the DReps',
  );
  expect(screen.queryByText('No DReps match')).not.toBeInTheDocument();
});

test.each(['loading', 'empty', 'error', 'stale', 'names'])(
  '%s state has no automated semantic accessibility violations',
  async (state) => {
    if (state === 'loading') {
      query.DReps = undefined;
      query.isDRepsLoading = true;
    }
    if (state === 'empty') query.DReps = response(0);
    if (state === 'error') {
      query.DReps = undefined;
      query.isError = true;
    }
    if (state === 'stale') query.DReps!.chainEpoch = 502;
    if (state === 'names') query.DReps = response(10, 5);
    const { container } = render(view());
    await expectNoAxeViolations(container);
  },
);

test('a newer URL change while a page is pending ends the page wait instead of loading forever', () => {
  const { rerender } = render(view());
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(screen.getByText('Loading page 2…')).toHaveAttribute('role', 'status');
  // The toolbar writes a new search before page 2 arrives; that navigation
  // supersedes the page request and lands on page 1 of the new result.
  nav.params = 's=babbage&on_chain=active&page=1&sort=votes&order=asc';
  rerender(view({ query: 'babbage' }));
  expect(screen.getByRole('table')).toBeInTheDocument();
  expect(screen.queryByText('Loading page 2…')).not.toBeInTheDocument();
});

test('the requested page arriving ends the wait and moves focus to the result count', () => {
  const { rerender } = render(view());
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  nav.params = 's=ada&on_chain=active&page=2&sort=votes&order=asc';
  query.DReps = { ...response(), currentPage: 2 };
  rerender(view({ page: 2 }));
  expect(screen.getByRole('table')).toBeInTheDocument();
  expect(document.activeElement).toHaveAttribute(
    'id',
    'directory-result-count',
  );
});
