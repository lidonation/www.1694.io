/** @vitest-environment node */
import { beforeEach, expect, test, vi } from 'vitest';
import { getPublicHomeActivity } from '@/services/requests/getPublicHomeActivity';
import { homeActivityQueryKey } from '../../types/activity';
import { QueryClient, dehydrate } from '@tanstack/react-query';
const fetcher = vi.fn();
vi.mock('@/constants/urls', () => ({
  urls: { baseServerUrl: 'https://api.example/base/' },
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
  fetcher.mockResolvedValue({ ok: true, json: async () => page });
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
        now={new Date('2026-11-28T00:00:00Z')}
        messages={messages}
      >
        {await Page()}
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  expect(html).toContain('A note');
  expect(html).toContain('href="/dreps/alice"');
  expect(html).toContain('Epoch');
  expect(html).not.toContain('<script');
});
vi.mock('@/components/home/HomeOpening', () => ({ HomeOpening: () => null }));
vi.mock('@/components/home/HomePanels', async () => {
  const { HomeActivity } = await import('@/components/home/HomeActivity');
  return { HomePanels: HomeActivity };
});
vi.mock('@/components/1694.io/LegacyCipRedirect', () => ({
  LegacyCipRedirect: () => null,
}));
vi.mock('@/navigation', () => ({
  Link: ({ children, ...p }: React.ComponentProps<'a'>) => (
    <a {...p}>{children}</a>
  ),
}));
