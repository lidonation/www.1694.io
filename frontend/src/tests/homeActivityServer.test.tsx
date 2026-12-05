/** @vitest-environment node */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { getPublicHomeActivity } from '@/services/requests/getPublicHomeActivity';
import { homeActivityQueryKey } from '../../types/activity';
import { QueryClient, dehydrate } from '@tanstack/react-query';
import { connection } from 'next/server';
import { homeMetricsFixture as metrics } from './fixtures/homeMetrics';

vi.mock('next/server', { spy: true });
const fetcher = vi.fn();
afterEach(() => vi.unstubAllGlobals());
vi.mock('@/constants/urls', () => ({
  urls: { baseServerUrl: 'https://api.example/base/' },
  CONFIGURED_NETWORK: 'preview',
}));
const page = {
  items: [
    {
      id: 'n',
      kind: 'note',
      cursor: 'n',
      time: '1',
      timestamp: '2026-11-27T09:00:00Z',
      epoch: 594,
      drep: { id: 'alice', name: 'Ada' },
      title: 'A note',
    },
  ],
  chainEpoch: 594,
  nextCursor: null,
  prevCursor: null,
  relocated: false,
  count: 1,
  updatedGroups: [],
  headCursor: null,
};
beforeEach(() => {
  vi.stubGlobal('fetch', fetcher);
  fetcher.mockReset();
  vi.mocked(connection).mockReset().mockResolvedValue(undefined);
});
test('public seed requests exactly seven with the delegation floor, no session, no redirects or shared HTML cache', async () => {
  fetcher.mockResolvedValue({ ok: true, json: async () => page });
  const seed = await getPublicHomeActivity();
  expect(seed).toEqual(page);
  const [url, options] = fetcher.mock.calls[0];
  expect(String(url)).toBe(
    'https://api.example/base/misc/activity?limit=7&minDelegationAda=500',
  );
  expect(options).toMatchObject({
    cache: 'no-store',
    redirect: 'error',
    headers: { Accept: 'application/json' },
  });
  expect(options.signal).toBeInstanceOf(AbortSignal);
  expect(options.headers).not.toHaveProperty('Cookie');
  expect(options.headers).not.toHaveProperty('Authorization');
  const client = new QueryClient();
  client.setQueryData(homeActivityQueryKey, seed);
  expect(dehydrate(client).queries[0].state.data).toEqual(page);
});
test.each(['non-ok', 'malformed', 'throw', 'group'])(
  'failed %s seed is isolated from the rest of Home',
  async (kind) => {
    let body: unknown = page;
    if (kind === 'malformed') body = { items: [{}] };
    if (kind === 'group')
      body = {
        ...page,
        items: [{ ...page.items[0], kind: 'delegation_group' }],
      };
    if (kind === 'throw') fetcher.mockRejectedValue(new Error('unavailable'));
    else
      fetcher.mockResolvedValue({
        ok: kind !== 'non-ok',
        json: async () => body,
      });
    expect(await getPublicHomeActivity()).toBeUndefined();
  },
);

test('Home renders the hydrated entries and profile links in anonymous HTML without scripts', async () => {
  fetcher.mockImplementation(async (url) => ({
    ok: true,
    json: async () => (String(url).includes('/metrics') ? metrics : page),
  }));
  const { default: Page } = await import('@/app/[locale]/page');
  const { renderToString } = await import('react-dom/server');
  const { NextIntlClientProvider } = await import('next-intl');
  const { QueryClientProvider } = await import('@tanstack/react-query');
  const messages = (await import('../../messages/en.json')).default;
  const html = renderToString(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider
        locale="en"
        timeZone="UTC"
        now={new Date('2026-12-01T11:00:00Z')}
        messages={messages}
      >
        {await Page()}
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  expect(html).toContain('812 / 1,204');
  expect(html).toContain('2026-12-01T10:00:00.000Z');
  expect(html).toContain('₳\u00a05.21B');
  expect(html).not.toMatch(/₳\s*0\.00/);
  expect(html).toContain('A note');
  expect(html).toContain('href="/dreps/alice/timeline"');
  expect(html).toContain('Epoch');
  expect(html).not.toContain('<script');
});
vi.mock('@/components/home/HomePanels', async () => {
  const { HomeActivity } = await import('@/components/home/HomeActivity');
  return { HomePanels: HomeActivity };
});
vi.mock('@/components/1694.io/LegacyCipRedirect', () => ({
  LegacyCipRedirect: () => null,
}));
vi.mock('@/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  Link: ({ children, ...p }: React.ComponentProps<'a'>) => (
    <a {...p}>{children}</a>
  ),
}));

test('server outages are readable errors, not loading skeletons or successful empty snapshots', async () => {
  fetcher.mockRejectedValue(new Error('offline'));
  const { default: Page } = await import('@/app/[locale]/page');
  const { renderToString } = await import('react-dom/server');
  const { NextIntlClientProvider } = await import('next-intl');
  const { QueryClientProvider } = await import('@tanstack/react-query');
  const messages = (await import('../../messages/en.json')).default;
  const html = renderToString(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
        {await Page()}
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  expect(html).toContain('We could not load the governance outlook');
  expect(html).toContain('We could not load recent activity');
  expect(html).not.toContain('Loading governance outlook');
  expect(html).not.toContain('No recent activity');
  expect(html).toContain('Browse all DReps');
  expect(html).not.toMatch(/₳\s*0\.00/);
});

test('Home waits for a request before starting both public reads concurrently', async () => {
  const { default: Page } = await import('@/app/[locale]/page');
  const request = Promise.withResolvers<void>();
  const pending = Promise.withResolvers<{ ok: boolean }>();
  vi.mocked(connection).mockReturnValue(request.promise);
  fetcher.mockReturnValue(pending.promise);
  const result = Page();
  try {
    expect(connection).toHaveBeenCalledOnce();
    expect(fetcher).not.toHaveBeenCalled();
    request.resolve();
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    expect(
      fetcher.mock.calls.map(([url]) => new URL(url).pathname).sort(),
    ).toEqual(['/base/misc/activity', '/base/misc/metrics']);
  } finally {
    request.resolve();
    pending.resolve({ ok: false });
    await result;
  }
});
