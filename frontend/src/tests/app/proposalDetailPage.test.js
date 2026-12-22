import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import ProposalStatus from '@/app/[locale]/proposal-detail-status/page';
import ProposalDetailPage from '@/app/[locale]/cardano-governance-proposals/[id]/page';
import { generateMetadata } from '@/app/[locale]/cardano-governance-proposals/[id]/layout';
import { loadProposalDetail } from '@/services/requests/getProposalDetail';
import { getOgImageHash } from '@/services/requests/ogImages';

vi.mock('next-intl/server', async () => ({
  getTranslations: async ({ locale, namespace }) => {
    const { createTranslator } = await import('next-intl');
    const { getLocaleMessages } = await import('@/i18n/messages');
    return createTranslator({
      locale,
      namespace,
      messages: await getLocaleMessages(locale),
    });
  },
}));
vi.mock('@/services/requests/getProposalDetail', () => ({
  loadProposalDetail: vi.fn(),
}));
vi.mock('@/services/requests/ogImages', () => ({
  getOgImageHash: vi.fn(async () => null),
}));
vi.mock('@/components/proposals/ProposalDetailClient', () => ({
  ProposalDetailClient: () => null,
}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_HTTP_ERROR_FALLBACK;404');
  },
}));
const params = Promise.resolve({ locale: 'en', id: '20' });
beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllEnvs());
describe('server proposal route', () => {
  test('unknown records return the framework 404 rather than an unavailable page', async () => {
    loadProposalDetail.mockResolvedValue({ status: 'not-found' });
    await expect(ProposalDetailPage({ params })).rejects.toThrow('404');
  });
  test('request failure keeps the public recovery page and cannot be indexed', async () => {
    loadProposalDetail.mockResolvedValue({ status: 'failed' });
    const page = await ProposalDetailPage({ params });
    expect(page.props.seed).toEqual({ status: 'failed' });
    expect((await generateMetadata({ params })).robots.index).toBe(false);
  });
  test('identity and text are seeded on the server with record-specific metadata', async () => {
    const value = {
      record: {
        title: 'Libraries',
        group: { name: 'Group' },
        cycle: { label: 'Round two' },
      },
      document: { attributes: {} },
      sourceFailed: false,
    };
    loadProposalDetail.mockResolvedValue({ status: 'found', value });
    const page = await ProposalDetailPage({ params });
    expect(page.props.seed.value).toBe(value);
    expect(page.props.canonicalUrl).toBe(
      'https://www.1694.io/en/cardano-governance-proposals/20',
    );
    const metadata = await generateMetadata({ params });
    expect(metadata.title).toBe('Libraries');
    expect(metadata.description).toBe('Libraries · Group · Round two');
    expect(metadata.robots.index).toBe(true);
  });
  test('a budget proposal page links its stored OG image by content hash (#796)', async () => {
    const id = `${'b'.repeat(64)}#4`;
    const hash = 'ab12'.repeat(8);
    getOgImageHash.mockResolvedValue(hash);
    loadProposalDetail.mockResolvedValue({
      status: 'found',
      value: {
        record: null,
        document: { attributes: {} },
        sourceFailed: false,
      },
    });
    const metadata = await generateMetadata({
      params: Promise.resolve({ locale: 'en', id: id.replace('#', '%23') }),
    });
    expect(getOgImageHash).toHaveBeenCalledWith('budget-proposal', id, 'en');
    expect(metadata.openGraph.images[0].url).toBe(
      `/og/budget-proposal/${encodeURIComponent(id)}/${hash}.png`,
    );
    expect(metadata.twitter.images[0].url).toBe(
      metadata.openGraph.images[0].url,
    );
  });
  test.each(['#', '%23'])(
    'metadata, page, and client share the same on-chain ID with %s',
    async (separator) => {
      const hash = 'a'.repeat(64);
      const id = `${hash}#0`;
      const routeParams = Promise.resolve({
        locale: 'en',
        id: `${hash}${separator}0`,
      });
      loadProposalDetail.mockResolvedValue({ status: 'failed' });

      const page = await ProposalDetailPage({ params: routeParams });
      await generateMetadata({ params: routeParams });

      expect(loadProposalDetail.mock.calls).toEqual([[id], [id]]);
      expect(page.props.id).toBe(id);
      expect(page.props.canonicalUrl).toBe(
        `https://www.1694.io/en/cardano-governance-proposals/${hash}%230`,
      );
    },
  );
  test('failed external text leaves a known identity rather than a false 404', async () => {
    const value = {
      record: {
        title: 'Still known',
        group: { name: 'Group' },
        cycle: { label: 'Round' },
      },
      document: null,
      sourceFailed: true,
    };
    loadProposalDetail.mockResolvedValue({ status: 'found', value });
    expect(
      (await ProposalDetailPage({ params })).props.seed.value.record.title,
    ).toBe('Still known');
    expect((await generateMetadata({ params })).title).toBe('Still known');
  });
});

test('status recovery keeps the configured canonical origin and addressed record', async () => {
  vi.stubEnv('SITE_ORIGIN', 'https://preview.example');
  const page = await ProposalStatus({
    params: Promise.resolve({ locale: 'de' }),
    searchParams: Promise.resolve({ id: '00020', status: '503' }),
  });
  expect(page.props.canonicalUrl).toBe(
    'https://preview.example/de/cardano-governance-proposals/20',
  );
});

test.each(['en', 'de', 'ja', 'sw', 'zh', 'vi'])(
  '%s metadata uses selected proposal copy, not English fallback',
  async (locale) => {
    const { getLocaleMessages } = await import('@/i18n/messages');
    loadProposalDetail.mockResolvedValue({ status: 'not-found' });
    const messages = await getLocaleMessages(locale);
    const metadata = await generateMetadata({
      params: Promise.resolve({ locale, id: '404' }),
    });
    expect(metadata.title).toBe(messages.proposalDetail.proposal);
  },
);
