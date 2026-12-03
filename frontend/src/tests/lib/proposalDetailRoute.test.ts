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
test.each(['not-found', 'failed'] as const)(
  'proposal %s keeps its HTTP status, recovery link and noindex',
  async (status) => {
    vi.mocked(getProposalDetail).mockResolvedValue({ status });
    const response = await proposalDetailRouteResponse(
      new URL('https://app.test/en/cardano-governance-proposals/20'),
    );
    expect(response?.status).toBe(status === 'not-found' ? 404 : 503);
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
