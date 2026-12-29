import { fireEvent, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { MboDetail } from '@/components/mbos/MboDetail';
import { externalConfig } from '@/lib/external/config';
import { mboGroupsSchema } from '@/lib/mboGroups';
import { resetPreferences, setPreference } from '@/lib/preferences/store';
import axios from '@/services/axiosInstance';
import { chartSample } from '@/tests/fixtures/cycleFigures';
import {
  closed,
  lump,
  returns,
  source,
  unpublished,
} from '@/tests/fixtures/cycleSummary';
import { mandate } from '@/tests/fixtures/mandate';
import fixture from '../../../cypress/fixtures/mbo-groups.json';
import { headingViolations } from '../../../cypress/support/headingHierarchy';
import { detail, detailSelecting } from './mboDetailFixtures';
import { expectNoAxeViolations, renderUi } from './ui/helpers';
import { wholeText } from '@/tests/utils/wholeText';

const nav = vi.hoisted(() => ({
  search: '',
  router: { replace: vi.fn(), push: vi.fn() },
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useSearchParams: () => new URLSearchParams(nav.search),
  usePathname: () => '/en/cardano-mbos-groups/intersect',
  useRouter: () => nav.router,
}));
vi.mock('@/services/axiosInstance', () => ({ default: { get: vi.fn() } }));
const groups = mboGroupsSchema.parse(fixture);
const get = vi.mocked(axios.get);
const metadata = (
  group: string,
  slug: string,
  mandateAction: typeof mandate | null = null,
) => ({
  cycle: {
    slug,
    label: slug,
    state: 'closed',
    steps: [],
    startDate: '2025-04-01',
    endDate: '2025-05-05',
    dateMeaning: 'Test fixture',
    sources: [],
  },
  group: { slug: group },
  mandateAction,
});
const actionGate = externalConfig.internalPageAvailable;

beforeEach(() => {
  nav.search = '';
  get.mockReset();
  externalConfig.internalPageAvailable = true;
  resetPreferences();
});
afterEach(() => {
  externalConfig.internalPageAvailable = actionGate;
  resetPreferences();
});

function renderGroup(
  slug = closed.group,
  cycle = closed.cycle,
  theme = 'light',
  overrides: Partial<(typeof groups)[number]> = {},
) {
  const entry = groups.find((group) => group.slug === slug)!;
  const selected = {
    slug: cycle,
    label: cycle === 'round-1' ? 'Round 1' : 'Budget 2025',
  };
  const group = {
    ...entry,
    ...overrides,
    cycles: [selected],
    defaultCycle: cycle,
  };
  // Figures follow the API's selection; an unknown address cycle is corrected.
  const requested = new URLSearchParams(nav.search).get('cycle') ?? cycle;
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return renderUi(
    <QueryClientProvider client={client}>
      <div data-theme={theme}>
        <MboDetail
          detail={detailSelecting(slug, selected, requested)}
          group={group}
          groups={groups}
        />
      </div>
    </QueryClientProvider>,
  );
}
const section = () => screen.getByRole('region', { name: 'Cycle figures' });
const aside = () =>
  screen.getByRole('complementary', { name: 'Where this comes from' });

test.each(['', '?cycle=2025-cardano-budget'])(
  'keeps the Intersect cycle outline within h3 (%j)',
  async (search) => {
    nav.search = search;
    const data = {
      ...closed,
      cycle: '2025-cardano-budget',
      series: { steps: chartSample.summary.series.steps },
    };
    get.mockImplementation(async (path) => ({
      data: path.endsWith('/summary') ? data : metadata(data.group, data.cycle),
    }));
    const { container } = renderGroup(data.group, data.cycle);
    const charts = await within(section()).findByRole('button', {
      name: 'Show the cycle figures',
    });
    expect(headingViolations(container)).toEqual([]);

    fireEvent.click(charts);
    expect(headingViolations(container)).toEqual([]);
    const summary = within(section()).getByRole('region', {
      name: 'Cycle summary',
    });
    expect(
      within(summary)
        .getAllByRole('heading', { level: 3 })
        .map((h) => h.textContent),
    ).toEqual([
      'Reached the chain',
      'Governance outcome',
      'Awarded and distributed',
      'Returned to treasury',
    ]);
    expect(
      within(section()).getByRole('article', {
        name: 'Where proposals dropped out',
      }),
    ).toBeVisible();
  },
);

for (const theme of ['light', 'dark']) {
  test(`selected cycle compares sourced figures in words and restores focus when hidden (${theme})`, async () => {
    const data = structuredClone(lump);
    data.series.returnedToTreasury = returns;
    data.bySource.push({
      metric: 'returned_ada',
      primary: { ...returns, value: '0' },
      reportState: 'no figure from the group',
      reports: [],
    });
    data.cards.awards.made = unpublished;
    get.mockImplementation(async (path) => ({
      data: path.endsWith('/summary') ? data : metadata(lump.group, lump.cycle),
    }));
    renderGroup(lump.group, lump.cycle, theme);
    expect(
      await within(section()).findByText(
        wholeText('The two differ by ₳ 1.00.'),
      ),
    ).toBeVisible();
    expect(within(section()).getByText(unpublished.reason)).toBeVisible();
    const show = within(aside()).getByRole('button', {
      name: 'Show source comparison',
    });
    show.focus();
    fireEvent.click(show);
    expect(show).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(aside()).getByText(wholeText('The two differ by ₳ 1.00.')),
    ).toBeVisible();
    expect(within(aside()).getByText(returns.value.scanned)).toBeVisible();
    expect(
      within(aside()).getByRole('link', { name: /DAO's own report/ }),
    ).toHaveAttribute('href', new URL(source.url).href);
    expect(within(aside()).getByText('₳ 0.00')).toBeVisible();
    const hide = within(aside()).getByRole('button', {
      name: 'Hide source comparison',
    });
    hide.focus();
    fireEvent.click(hide);
    expect(show).toHaveFocus();
    expect(show).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('heading', { name: 'Cycle charts' })).toBeVisible();
    expect(
      get.mock.calls
        .map(([url]) => url)
        .filter((url) => url.endsWith('/summary')),
    ).toEqual(['/funding-groups/cardano-builder-dao/cycles/round-1/summary']);
    expect(
      screen.queryByRole('heading', { name: 'Mandate action' }),
    ).toBeNull();
    await expectNoAxeViolations(aside());
  }, 15_000);
}

test('loading, transport failure, and retry leave the identity and other records in place', async () => {
  let reject!: (error: Error) => void;
  const pending = new Promise((_, fail) => {
    reject = fail;
  });
  get.mockImplementation(async (path) =>
    path.endsWith('/summary')
      ? pending
      : {
          data: metadata(closed.group, closed.cycle, mandate),
        },
  );
  renderGroup();
  const identity = screen.getByRole('heading', { level: 1, name: 'Intersect' });
  expect(
    within(section()).getByText('Loading cycle summary…'),
  ).toBeInTheDocument();
  expect(
    await screen.findByRole('heading', { name: 'Mandate action' }),
  ).toBeVisible();
  reject(new Error('request failed'));
  const retry = await within(section()).findByRole('button', {
    name: 'Retry cycle summary',
  });
  expect(within(section()).getAllByText('—')).toHaveLength(4);
  expect(identity).toBeVisible();
  expect(
    screen.getByRole('heading', { name: 'Funding for own work' }),
  ).toBeVisible();
  get.mockResolvedValueOnce({ data: closed });
  fireEvent.click(retry);
  expect(await within(section()).findByText(/39 of 194/)).toBeVisible();
  expect(within(section()).queryByText(/could not be loaded/)).toBeNull();
});

test('a partial failure leaves independent measured cards and the reported figure available', async () => {
  const data = structuredClone(lump);
  const failed = {
    state: 'failed' as const,
    source,
    reason: 'Source unavailable',
  };
  data.cards.distribution.distributed = failed;
  data.bySource[1].primary = failed;
  get.mockImplementation(async (path) => ({
    data: path.endsWith('/summary') ? data : metadata(lump.group, lump.cycle),
  }));
  renderGroup(lump.group, lump.cycle);
  expect(
    await within(section()).findByText(/Some sources could not be loaded/),
  ).toBeVisible();
  expect(
    within(section()).getByRole('button', { name: 'Retry cycle summary' }),
  ).toBeVisible();
  expect(within(section()).getByText('—')).toBeVisible();
  expect(within(section()).getByText(returns.value.scanned)).toBeVisible();
  fireEvent.click(
    within(aside()).getByRole('button', { name: 'Show source comparison' }),
  );
  expect(within(aside()).getByText('—')).toBeVisible();
  expect(within(aside()).getByText('₳ 5,541,337.00')).toBeVisible();
});

test.each(['1694', 'govtool', 'adastat'] as const)(
  'mandate follows the %s governance preference even when a summary fails',
  async (preference) => {
    setPreference('governanceActionView', preference);
    get.mockImplementation(async (path) => {
      if (path.endsWith('/summary')) throw new Error('Unavailable');
      return {
        data: metadata(closed.group, closed.cycle, mandate),
      };
    });
    renderGroup();
    expect(
      await screen.findByRole('link', { name: /View the action:/ }),
    ).toHaveAttribute(
      'href',
      expect.stringContaining('/cardano-governance-actions/'),
    );
    if (preference === '1694')
      expect(
        screen.queryByRole('link', { name: /Open on (GovTool|AdaStat)/ }),
      ).toBeNull();
    else
      expect(
        screen.getByRole('link', { name: new RegExp(preference, 'i') }),
      ).toHaveAttribute('target', '_blank');
  },
);

test('no published cycle means no summary read or disclosure', () => {
  renderUi(
    <MboDetail
      detail={detail('pragma')}
      group={groups.find(({ slug }) => slug === 'pragma')}
      groups={groups}
    />,
  );
  expect(screen.queryByRole('heading', { name: 'Cycle figures' })).toBeNull();
  expect(
    within(aside()).queryByRole('button', { name: 'Show source comparison' }),
  ).toBeNull();
  expect(get).not.toHaveBeenCalled();
});

test('an unrecognised cycle address reads figures only for the cycle the API selected', async () => {
  nav.search = 'cycle=no-such-cycle';
  get.mockImplementation(async () => ({ data: closed }));
  renderGroup();
  expect(
    screen.getByText(
      'We could not find the cycle “no-such-cycle”, so this shows Budget 2025.',
    ),
  ).toBeVisible();
  expect(
    await screen.findByRole('region', { name: 'Cycle figures' }),
  ).toBeVisible();
  const asked = JSON.stringify(get.mock.calls);
  expect(asked).toContain(closed.cycle);
  expect(asked).not.toContain('no-such-cycle');
});

test('a group without funding keeps its chosen cycle but reads no figures', () => {
  nav.search = `cycle=${closed.cycle}`;
  renderGroup(closed.group, closed.cycle, 'light', {
    fundingSummary: {
      state: 'not-applicable',
      model: 'not-applicable',
      label: 'Not applicable',
      reason: 'Test fixture',
    },
  });
  expect(screen.queryByText(/We could not (find|recognise)/)).toBeNull();
  expect(screen.getByRole('combobox', { name: /Cycle/ })).toHaveTextContent(
    'Budget 2025',
  );
  expect(screen.queryByRole('region', { name: 'Cycle figures' })).toBeNull();
  expect(get).not.toHaveBeenCalled();
});

test('a stale open cycle is warned about once, by the funding process', async () => {
  const opened = { ...metadata(closed.group, closed.cycle) };
  opened.cycle = { ...opened.cycle, state: 'open' };
  get.mockImplementation(async (path) => {
    if (path === '/actions-proposals/freshness')
      return {
        data: {
          group: closed.group,
          cycle: closed.cycle,
          stale: true,
          final: false,
          readAt: '2026-11-19',
        },
      };
    return { data: path.endsWith('/summary') ? closed : opened };
  });
  const entry = groups.find((group) => group.slug === closed.group)!;
  const selected = { slug: closed.cycle, label: 'Budget 2025' };
  const stale = { ...selected, state: 'open', stale: true };
  renderUi(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MboDetail
        detail={detailSelecting(closed.group, stale)}
        group={{ ...entry, cycles: [selected], defaultCycle: closed.cycle }}
        groups={groups}
      />
    </QueryClientProvider>,
  );
  expect(
    await screen.findByRole('region', { name: 'Cycle figures' }),
  ).toBeVisible();
  await vi.waitFor(() =>
    expect(get).toHaveBeenCalledWith(
      `/funding-groups/${closed.group}/cycles/${closed.cycle}`,
      expect.anything(),
    ),
  );
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(screen.getAllByText(/may be out of date/)).toHaveLength(1);
  expect(screen.getByText('This open cycle may be out of date')).toBeVisible();
  expect(JSON.stringify(get.mock.calls)).not.toContain('freshness');
});
