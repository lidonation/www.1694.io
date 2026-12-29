import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import { FooterWithWallet } from '@/components/layout/FooterWithWallet';
import { sectionLabels } from '@/lib/reviewCopy';
import { reviewSections } from '@/lib/reviewRoutes';
import messages from '../../../messages/en.json';

const auth = vi.hoisted(() => ({ signedIn: true }));
const counts = vi.hoisted(() => vi.fn());
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({
    isAuthenticated: auth.signedIn,
    isAuthenticating: false,
    accountInfo: auth.signedIn ? { stakeKeyBech32: 'stake1reviewer' } : null,
  }),
}));
vi.mock('@/services/requests/reviewer', () => ({
  getReviewCounts: counts,
  reviewNotFound: (error: Error) => error.message === '404',
}));

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={messages}>
        <FooterWithWallet />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );

beforeEach(() => {
  auth.signedIn = true;
  counts.mockReset();
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
});

test('a signed-in reviewer gets a link to every review screen', async () => {
  counts.mockResolvedValue({ total: 9 });
  show();
  const nav = await screen.findByRole('navigation', { name: 'Review' });
  for (const section of reviewSections)
    expect(
      within(nav).getByRole('link', { name: sectionLabels[section] }),
    ).toHaveAttribute('href', `/en/review/${section}`);
});

test.each(['404', '503'])(
  'anyone else signed in sees no trace of it (%s)',
  async (status) => {
    counts.mockRejectedValue(new Error(status));
    show();
    await waitFor(() => expect(counts).toHaveBeenCalled());
    expect(screen.queryByRole('navigation', { name: 'Review' })).toBeNull();
  },
);

test('a signed-out visitor is never checked', () => {
  auth.signedIn = false;
  show();
  expect(counts).not.toHaveBeenCalled();
  expect(screen.queryByRole('navigation', { name: 'Review' })).toBeNull();
});
