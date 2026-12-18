import { PassThrough } from 'node:stream';
import { renderToPipeableStream } from 'react-dom/server';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import { expect, test, vi } from 'vitest';
import messages from '../../../messages/en.json';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import { getGovernanceActions } from '@/services/requests/governanceActions';
import Page, {
  generateMetadata,
} from '@/app/[locale]/cardano-governance-actions/page';
vi.mock('@/services/requests/governanceActions', () => ({
  getGovernanceActions: vi.fn(),
  getGovernanceAction: vi.fn(),
}));
vi.mock('next-intl/server', () => ({
  getTranslations: async (options?: { namespace?: 'governanceActionRoutes' }) =>
    createTranslator({ locale: 'en', messages, namespace: options?.namespace }),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/en/cardano-governance-actions',
}));
const id = canonicalGovernanceActionId('ab'.repeat(32))!;
const data = {
  data: [
    {
      id,
      txHash: 'ab'.repeat(32),
      certIndex: 0,
      title: 'Public action in raw HTML',
      type: 'info' as const,
      status: 'ratified' as const,
      statusEpoch: 670,
      statusDate: '2026-12-01T00:00:00Z',
      expirationEpoch: null,
      expirationDate: null,
      submissionEpoch: 669,
      submissionDate: null,
      withdrawalTotalLovelace: null,
      group: null,
      cycle: null,
      isMandate: null,
    },
  ],
  totalItems: 11,
  totalPages: 2,
  currentPage: 1,
  itemsPerPage: 10,
  updatedAt: null,
  epoch: null,
  chainEpoch: null,
  stale: null,
};
const params = Promise.resolve({ locale: 'en' as const });
async function renderListHtml(query: Record<string, string> = {}) {
  const element = await Page({ params, searchParams: Promise.resolve(query) });
  return new Promise<string>((resolve, reject) => {
    const output = new PassThrough();
    const chunks: Buffer[] = [];
    output.on('data', (chunk) => chunks.push(chunk));
    output.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    output.on('error', reject);
    const { pipe } = renderToPipeableStream(
      <NextIntlClientProvider locale="en" messages={messages}>
        {element}
      </NextIntlClientProvider>,
      { onAllReady: () => pipe(output), onError: reject },
    );
  });
}

test('raw server HTML contains named/statused rows, action hrefs and next-page links', async () => {
  vi.mocked(getGovernanceActions).mockResolvedValue({ kind: 'ok', data });
  const html = await renderListHtml();
  expect(html).toContain('Public action in raw HTML');
  expect(html).toContain('Ratified');
  expect(html).toContain(`href="/en/cardano-governance-actions/${id}"`);
  expect(html).toContain('href="/en/cardano-governance-actions?page=2"');
  const frame = html.slice(
    html.indexOf('data-action-frame'),
    html.indexOf('<h1'),
  );
  expect(frame).toContain('<nav');
  expect(frame).toContain('data-breadcrumb-notices');
  expect(html).toMatch(/data-action-source[^>]*>.*Source: Cardano/);
  expect(
    (await generateMetadata({ params, searchParams: Promise.resolve({}) }))
      .robots,
  ).toEqual({ index: true, follow: true });
});
test('direct filtered requests use the same normalized API state and bound indexability', async () => {
  vi.mocked(getGovernanceActions).mockResolvedValue({
    kind: 'ok',
    data: { ...data, currentPage: 2 },
  });
  const searchParams = Promise.resolve({
    q: 'Amaru & +',
    type: 'info',
    status: 'wrong',
    sort: 'oldest',
    page: '2',
    tracking: 'remove',
  });
  const metadata = await generateMetadata({ params, searchParams });
  expect(metadata.alternates?.canonical).toBe(
    'https://www.1694.io/en/cardano-governance-actions?q=Amaru+%26+%2B&type=info&sort=oldest&page=2',
  );
  expect(metadata.robots).toEqual({ index: false, follow: true });
  await Page({ params, searchParams });
  expect(getGovernanceActions).toHaveBeenLastCalledWith({
    q: 'Amaru & +',
    type: 'info',
    sort: 'oldest',
    page: 2,
  });
});
test('outages and untranslated locale bodies never become indexable', async () => {
  vi.mocked(getGovernanceActions).mockResolvedValue({ kind: 'unavailable' });
  expect(
    (await generateMetadata({ params, searchParams: Promise.resolve({}) }))
      .robots,
  ).toEqual({ index: false, follow: true });
  vi.mocked(getGovernanceActions).mockResolvedValue({ kind: 'ok', data });
  const metadata = await generateMetadata({
    params: Promise.resolve({ locale: 'de' }),
    searchParams: Promise.resolve({}),
  });
  expect(metadata.robots).toEqual({ index: false, follow: true });
  expect(metadata.alternates?.languages).toBeUndefined();
});

test('empty and out-of-range public pages cannot produce an indexable crawl space', async () => {
  for (const page of [1, 999]) {
    vi.mocked(getGovernanceActions).mockResolvedValue({
      kind: 'ok',
      data: { ...data, data: [], currentPage: page },
    });
    expect(
      (
        await generateMetadata({
          params,
          searchParams: Promise.resolve({ page: String(page) }),
        })
      ).robots,
    ).toEqual({ index: false, follow: true });
  }
});

test('empty, no-match, stale, dropped and outage states are readable before hydration', async () => {
  const render = renderListHtml;
  vi.mocked(getGovernanceActions).mockResolvedValue({
    kind: 'ok',
    data: { ...data, data: [], totalItems: 0, totalPages: 0 },
  });
  expect(await render()).toContain('<h2');
  expect(await render()).toContain('No governance actions yet');
  expect(await render({ q: 'nothing' })).toContain(
    'No governance actions match',
  );
  vi.mocked(getGovernanceActions).mockResolvedValue({
    kind: 'ok',
    data: {
      ...data,
      stale: true,
      epoch: 668,
      updatedAt: '2026-11-20T00:00:00Z',
    },
  });
  const stale = await render();
  expect(stale).toContain('Data may be stale');
  expect(stale).toContain('Check again');
  expect(stale).not.toContain('datePublished');
  expect(await render({ status: 'banana' })).toContain('status=banana');
  expect(
    (
      await generateMetadata({
        params,
        searchParams: Promise.resolve({ status: 'banana' }),
      })
    ).robots,
  ).toEqual({ index: false, follow: true });
  vi.mocked(getGovernanceActions).mockResolvedValue({ kind: 'unavailable' });
  const html = await render();
  expect(html).toMatch(/<h1[^>]*>Governance actions<\/h1>/);
  expect(html).toMatch(/<h2[^>]*>We could not load governance actions<\/h2>/);
  expect(html).toContain('role="alert"');
  expect(html).not.toContain('data-action-source');
  expect(html).not.toContain('0 governance actions');
});
