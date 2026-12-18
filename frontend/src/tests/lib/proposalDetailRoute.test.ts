import { expect, test, vi, afterEach } from 'vitest';
import { proposalDetailRouteResponse } from '@/lib/proposalDetailRoute';
import { getProposalDetail } from '@/services/requests/getProposalDetail';
vi.mock('@/services/requests/getProposalDetail', () => ({
  getProposalDetail: vi.fn(),
}));
vi.mock('@/lib/loopbackStatus', async (original) => ({
  ...(await original<typeof import('@/lib/loopbackStatus')>()),
  renderLoopbackStatus: () => Promise.resolve(null),
}));
afterEach(() => vi.clearAllMocks());
test.each(['not-found'] as const)(
  'proposal %s keeps its HTTP status, recovery link and noindex',
  async (status) => {
    vi.mocked(getProposalDetail).mockResolvedValue({ status });
    const response = await proposalDetailRouteResponse(
      new URL('https://app.test/en/cardano-governance-proposals/20'),
    );
    expect(response?.status).toBe(404);
    expect(response?.headers.get('x-robots-tag')).toContain('noindex');
    expect(await response?.text()).toContain(
      '/en/cardano-governance-proposals',
    );
  },
);
test('HEAD returns no body; prefetch and unrelated paths never read an upstream', async () => {
  vi.mocked(getProposalDetail).mockResolvedValue({ status: 'not-found' });
  const response = await proposalDetailRouteResponse(
    new URL('https://app.test/cardano-governance-proposals/20'),
    { head: true },
  );
  expect(response?.status).toBe(404);
  expect(await response?.text()).toBe('');
  vi.clearAllMocks();
  expect(
    await proposalDetailRouteResponse(
      new URL('https://app.test/en/cardano-governance-proposals/20'),
      { lookup: false },
    ),
  ).toBeNull();
  expect(
    await proposalDetailRouteResponse(new URL('https://app.test/en/dreps')),
  ).toBeNull();
  expect(getProposalDetail).not.toHaveBeenCalled();
});

test.each(['en', 'de', 'ja', 'sw', 'zh', 'vi'] as const)(
  '%s not-found keeps localized labels and HTTP status',
  async (locale) => {
    const { getLocaleMessages } = await import('@/i18n/messages');
    const messages = await getLocaleMessages(locale);
    const labels = messages.proposalDetail as Record<string, string>;
    vi.mocked(getProposalDetail).mockResolvedValue({ status: 'not-found' });
    const response = await proposalDetailRouteResponse(
      new URL(`https://app.test/${locale}/cardano-governance-proposals/20`),
    );
    expect(response?.status).toBe(404);
    expect(response?.headers.get('retry-after')).toBeNull();
    const html = await response!.text();
    expect(html).toContain(`<html lang="${locale}">`);
    expect(html).toContain(labels.notFound);
    expect(html).toContain(labels.back);
  },
);

test('a failed or timed-out lookup lets the page render instead of a 503', async () => {
  vi.mocked(getProposalDetail).mockResolvedValue({ status: 'failed' });
  await expect(
    proposalDetailRouteResponse(
      new URL('https://app.test/en/cardano-governance-proposals/20'),
    ),
  ).resolves.toBeNull();
});
