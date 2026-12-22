import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import {
  act,
  cleanup,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const getEpochParams = vi.hoisted(() => vi.fn());
vi.mock('@/services/requests/getEpochParams', () => ({
  default: getEpochParams,
}));

const opened: (() => void)[] = [];

/** A new page load: fresh modules over the same browser storage. */
async function openPage() {
  cleanup();
  vi.resetModules();
  const database = await import('@/lib/settings/database');
  const { settings } = await import('@/lib/settings/service');
  const definitions = await import('@/lib/settings/definitions');
  const hooks = await import('@/hooks/useSettings');
  return { database, settings, definitions, hooks };
}

function withQueries() {
  const client = new QueryClient();
  return function Queries({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
  };
}

beforeEach(() => {
  indexedDB = new IDBFactory();
  localStorage.clear();
  getEpochParams.mockReset();
  window.history.replaceState(null, '', '/en/analytics');
});
afterEach(() => {
  cleanup();
  opened.splice(0).forEach((close) => close());
  vi.restoreAllMocks();
});

test('values kept in local storage before the database move into it once', async () => {
  const visit = {
    kind: 'drep',
    href: '/dreps/ada',
    title: 'Ada',
    visitedAt: 1,
  };
  localStorage.setItem('1694.recent-visits', JSON.stringify([visit]));
  localStorage.setItem('notification-role', 'delegator');
  localStorage.setItem('voting-center-ai-model:1:drep:abc', 'model-x');
  localStorage.setItem('protocolParams', '{"min_fee_a":44}');
  localStorage.setItem('unrelated', 'kept');
  const { settings, definitions, database } = await openPage();
  await settings.load();
  const { readRecentVisits } = await import('@/lib/recentVisits');
  expect(readRecentVisits()).toEqual([visit]);
  expect(settings.get(definitions.notificationRoleSetting)).toBe('delegator');
  expect(settings.get(definitions.aiModelSetting(1, 'drep', 'abc'))).toBe(
    'model-x',
  );
  await waitFor(() => expect(Object.keys(localStorage)).toEqual(['unrelated']));
  expect(await database.readSetting('notificationRole')).toBe('delegator');
});

test('a blocked database leaves the old local storage entries in place and still reads them', async () => {
  localStorage.setItem('notification-role', 'delegator');
  vi.spyOn(indexedDB, 'open').mockImplementation(() => {
    throw new DOMException('blocked', 'SecurityError');
  });
  const { settings, definitions } = await openPage();
  await settings.load();
  expect(settings.get(definitions.notificationRoleSetting)).toBe('delegator');
  expect(localStorage.getItem('notification-role')).toBe('delegator');
});

test('a visit recorded before the settings load joins the stored ones', async () => {
  const first = await openPage();
  await first.database.writeSetting('recentVisits', [
    { kind: 'drep', href: '/dreps/ada', title: 'Ada', visitedAt: 1 },
    { kind: 'unknown', href: '/x', title: 'Dropped', visitedAt: 1 },
  ]);
  const { settings } = await openPage();
  const visits = await import('@/lib/recentVisits');
  visits.trackVisit({ kind: 'mbo', href: '/m/intersect', title: 'Intersect' });
  await settings.load();
  await waitFor(() =>
    expect(visits.readRecentVisits().map(({ title }) => title)).toEqual([
      'Intersect',
      'Ada',
    ]),
  );
});

test('a chart opens the way the last one was left, and switching one leaves the others alone', async () => {
  let page = await openPage();
  await page.settings.load();
  let charts = await import('@/components/charts/ChartTableSwitch');
  const one = renderHook(charts.useChartTable);
  const two = renderHook(charts.useChartTable);
  act(() => one.result.current[1](true));
  expect(one.result.current[0]).toBe(true);
  expect(two.result.current[0]).toBe(false);
  await waitFor(async () =>
    expect(await page.database.readSetting('view.charts')).toBe('table'),
  );
  page = await openPage();
  charts = await import('@/components/charts/ChartTableSwitch');
  const next = renderHook(charts.useChartTable);
  await waitFor(() => expect(next.result.current[0]).toBe(true));
});

test.each([
  ['/en/analytics?from=1&to=2', '?from=1&to=2&view=table'],
  ['/en/analytics?view=chart', '?view=chart'],
])(
  'the remembered view fills in an address that names none: %s',
  async (address, search) => {
    const { settings, definitions, hooks } = await openPage();
    settings.set(definitions.chartViewSetting, 'table');
    window.history.replaceState(null, '', address);
    renderHook(() =>
      hooks.useRememberedAddressView('view', definitions.chartViewSetting),
    );
    await act(() => settings.load());
    expect(window.location.search).toBe(search);
  },
);

test('the app-wide provider loads the settings and follows other tabs', async () => {
  const page = await openPage();
  const { SettingsProvider } =
    await import('@/components/providers/SettingsProvider');
  const { chartViewSetting } = page.definitions;
  function View() {
    return <p>{page.hooks.useSetting(chartViewSetting)[0]}</p>;
  }
  render(
    <SettingsProvider>
      <View />
    </SettingsProvider>,
  );
  expect(screen.getByText('chart')).toBeVisible();
  const otherTab = new BroadcastChannel('1694.settings');
  opened.push(() => otherTab.close());
  otherTab.postMessage({ key: 'view.charts', value: 'table' });
  expect(await screen.findByText('table')).toBeVisible();
});

test('a server setting shows the stored copy at once, then keeps the current one', async () => {
  const published = (cardano: string) => ({
    notice: null,
    footerLinks: { cardano },
  });
  const page = await openPage();
  const setting = page.definitions.siteDisplaySetting('en');
  page.settings.set(setting, published('https://cardano.org/old'));
  await page.settings.load();
  let answer = (_: ReturnType<typeof published>) => {};
  const { result } = renderHook(
    () =>
      page.hooks.useServerSetting(setting, {
        queryKey: ['display'],
        queryFn: () =>
          new Promise<ReturnType<typeof published>>((resolve) => {
            answer = resolve;
          }),
      }),
    { wrapper: withQueries() },
  );
  expect(result.current.data).toEqual(published('https://cardano.org/old'));
  expect(result.current.isPlaceholderData).toBe(true);
  act(() => answer(published('https://cardano.org/new')));
  await waitFor(() => expect(result.current.isPlaceholderData).toBe(false));
  await waitFor(async () =>
    expect(await page.database.readSetting('server.siteDisplay:en')).toEqual(
      published('https://cardano.org/new'),
    ),
  );
});

test('a stored notice that ended while the site was closed is not shown', async () => {
  const { settings, definitions } = await openPage();
  const setting = definitions.siteDisplaySetting('en');
  settings.set(setting, {
    footerLinks: {},
    notice: {
      language: 'en',
      message: 'Ended',
      link: null,
      endsAt: '2020-01-01T00:00:00.000Z',
    },
  });
  expect(settings.get(setting)).toEqual({ footerLinks: {}, notice: null });
});

test('ending a role session forgets the account settings and nothing else', async () => {
  const { settings, definitions, database } = await openPage();
  const { setGovernanceSession } =
    await import('@/components/votingCenter/useVotingCenter');
  settings.set(definitions.chartViewSetting, 'table');
  await database.writeSetting('server.account.notifications:drep:abc', []);
  setGovernanceSession(new QueryClient(), null);
  await waitFor(async () =>
    expect([...(await database.readSettings()).keys()]).toEqual([
      'view.charts',
    ]),
  );
});

test('network parameters are served from the database, refreshed, and read anew once old', async () => {
  const start = Date.now();
  const clock = vi.spyOn(Date, 'now').mockReturnValue(start);
  await openPage();
  const { readProtocolParameters } = await import('@/lib/protocolParameters');
  getEpochParams.mockResolvedValueOnce({ epoch_no: 1 });
  expect(await readProtocolParameters()).toEqual({ epoch_no: 1 });
  getEpochParams.mockResolvedValueOnce({ epoch_no: 2 });
  expect(await readProtocolParameters()).toEqual({ epoch_no: 1 });
  await waitFor(() => expect(getEpochParams).toHaveBeenCalledTimes(2));
  clock.mockReturnValue(start + 2 * 60 * 60 * 1000);
  getEpochParams.mockResolvedValueOnce({ epoch_no: 3 });
  expect(await readProtocolParameters()).toEqual({ epoch_no: 3 });
  clock.mockReturnValue(start + 4 * 60 * 60 * 1000);
  getEpochParams.mockRejectedValueOnce(new Error('offline'));
  expect(await readProtocolParameters()).toEqual({ epoch_no: 3 });
});
