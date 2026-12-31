import { beforeEach, expect, test, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import en from '../../../../messages/en.json';
import { EntityDirectoryPage } from '@/components/entities/EntityDirectoryPage';

const nav = vi.hoisted(() => ({
  current: 'view=table',
  router: { replace: vi.fn(), push: vi.fn() },
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useSearchParams: () => new URLSearchParams(nav.current),
  usePathname: () => '/en/cardano-treasury-funded-entities',
  useRouter: () => nav.router,
}));
const response = (name: string) =>
  Response.json({
    data: [
      {
        slug: 'sample',
        name,
        kind: 'company',
        status: 'unclaimed',
        logoAllowed: false,
        logo: null,
        governanceActionsCount: 0,
        offChainProposalsCount: 0,
        awarded: { kind: 'not published' },
      },
    ],
    totalEntities: 1,
    totalItems: 1,
    totalPages: 1,
    currentPage: 1,
    itemsPerPage: 50,
    readAt: null,
    updatedAt: null,
    epoch: null,
    chainEpoch: null,
    stale: null,
  });
beforeEach(() => {
  nav.current = 'view=table';
  vi.clearAllMocks();
});

test('a new order keeps the table and the focus on its header, and a search does not', async () => {
  let answer: (value: Response) => void = () => {};
  const waiting = () =>
    new Promise<Response>((resolve) => {
      answer = resolve;
    });
  const fetcher = vi
    .fn<() => Promise<Response>>()
    .mockResolvedValueOnce(response('First order'))
    .mockImplementation(waiting);
  vi.stubGlobal('fetch', fetcher);
  const client = new QueryClient();
  const view = () => (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <EntityDirectoryPage initialQuery="other" />
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
  const { container, rerender } = render(view());
  await screen.findByRole('cell', { name: /First order/ });
  const header = screen.getByRole('button', { name: 'Paid out so far' });
  header.focus();
  fireEvent.click(header);
  expect(nav.router.push).toHaveBeenLastCalledWith(
    '/en/cardano-treasury-funded-entities?view=table&sort=paid',
    { scroll: false },
  );
  nav.current = 'view=table&sort=paid';
  rerender(view());
  expect(screen.getByRole('cell', { name: /First order/ })).toBeVisible();
  expect(container.querySelector('[aria-busy=true]')).not.toBeNull();
  expect(header).toHaveFocus();
  answer(response('Second order'));
  await screen.findByRole('cell', { name: /Second order/ });
  expect(header).toHaveFocus();
  nav.current = 'view=table&q=else&sort=paid';
  rerender(view());
  await waitFor(() => expect(screen.queryByRole('table')).toBeNull());
  vi.unstubAllGlobals();
});
