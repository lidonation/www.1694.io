import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { expect, test, vi } from 'vitest';
import ProposalComments from '@/components/proposals/ProposalComments';

vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({ wallet: { isConnected: false } }),
  useModals: () => ({ openModal: vi.fn() }),
}));
vi.mock('@/context/globalNotificationContext', () => ({
  useGlobalNotifications: () => ({}),
}));
vi.mock('@/hooks/usePdfTokenManager', () => ({
  usePdfTokenManager: () => ({}),
}));
vi.mock('@/hooks/useGetDRepRegistrationQuery', () => ({
  useGetDRepRegistrationQuery: () => ({}),
}));
vi.mock('@/hooks/useGetActionProposalCommentsQuery', () => ({
  useGetActionProposalCommentsQuery: () => ({
    comments: {
      data: [
        {
          id: 1,
          attributes: {
            comment_parent_id: null,
            user_govtool_username: 'reader',
            createdAt: '2026-11-20T10:00:00Z',
            comment_text:
              '### Budget feedback\n\n![chart](https://images.example.test/chart.png)',
          },
        },
      ],
    },
  }),
}));

test('budget proposal comments use the authored Markdown rules', () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={{}}>
        <ProposalComments proposal={{ attributes: { master_id: 1 } }} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  expect(
    screen.getByRole('heading', { level: 4, name: 'Budget feedback' }),
  ).toBeInTheDocument();
  expect(
    screen.getByText('![chart](https://images.example.test/chart.png)'),
  ).toBeInTheDocument();
  expect(screen.queryByRole('img', { name: 'chart' })).not.toBeInTheDocument();
});
