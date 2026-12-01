import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import { ImpactTab } from '@/components/voters/ImpactTab';
import axiosInstance from '@/services/axiosInstance';
import messages from '../../../messages/en.json';
import { impactPage, IMPACT_ADDRESS, OTHER_DREP } from '../fixtures/impact';
const state = vi.hoisted(() => ({
  params: '',
  address: '',
  authenticated: false,
  stake: '',
}));
vi.mock('next/navigation', () => ({
  useParams: () => ({ voterId: state.address }),
  useSearchParams: () => new URLSearchParams(state.params),
  usePathname: () => '/en/voters/address/impact',
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    isAuthenticated: state.authenticated,
    accountInfo: { stakeKeyBech32: state.stake },
  }),
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({ latestEpoch: 600 }),
}));
vi.mock('@/navigation', () => ({
  Link: ({ children, ...props }: React.ComponentProps<'a'>) => (
    <a {...props}>{children}</a>
  ),
}));
vi.mock('@/services/axiosInstance', () => ({ default: { get: vi.fn() } }));
const get = vi.mocked(axiosInstance.get);
function show() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const content = (
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={client}>
        <ImpactTab />
      </QueryClientProvider>
    </NextIntlClientProvider>
  );
  return {
    ...render(content),
    refresh() {
      this.rerender(content);
    },
    client,
  };
}
beforeEach(() => {
  state.params = '';
  state.address = IMPACT_ADDRESS;
  state.authenticated = false;
  state.stake = IMPACT_ADDRESS;
  get.mockReset();
  get.mockResolvedValue({ data: impactPage() });
});
test('ownership requires the authenticated address, and every public request is abortable', async () => {
  const view = show();
  await screen.findByText('37 votes on 36 governance actions · 2 DReps');
  expect(
    screen.getByRole('heading', { name: 'Votes this delegation counted in' }),
  ).toBeVisible();
  expect(get).toHaveBeenCalledWith(
    `/voters/${IMPACT_ADDRESS}/governance-actions`,
    expect.objectContaining({ signal: expect.any(AbortSignal) }),
  );
  view.unmount();
  view.client.clear();
  state.authenticated = true;
  show();
  await screen.findByRole('heading', {
    name: 'Votes your delegation counted in',
  });
});
test('filter URL requests a separate filtered page and keeps unfiltered summary without leaking counted rows', async () => {
  state.params = `drep=${OTHER_DREP}&page=3`;
  get.mockImplementation(async (_url, config) => {
    const data = impactPage();
    if ((config?.params as URLSearchParams).get('drep')) {
      data.currentPage = 3;
      data.summary.byDrep = [];
      data.summary.actions = 1;
      data.totalItems = 1;
    }
    return { data };
  });
  show();
  await screen.findByText(/^1 governance action ·/);
  await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  expect(
    get.mock.calls.map(([, config]) => config?.params.toString()).sort(),
  ).toEqual([`page=1&perPage=5`, `page=3&perPage=5&drep=${OTHER_DREP}`].sort());
  expect(screen.getByRole('region', { name: 'By DRep' })).toHaveTextContent(
    'Ada Lovelace',
  );
});
test('a DRep absent from the complete record does not make an invalid filtered request', async () => {
  state.params = 'drep=invalid&page=999';
  show();
  await screen.findByRole('heading', {
    name: 'This DRep is not in this address’s record',
  });
  expect(get).toHaveBeenCalledTimes(1);
  expect((get.mock.calls[0][1]?.params as URLSearchParams).has('drep')).toBe(
    false,
  );
});
