import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, test, vi } from 'vitest';
import Footer from '@/components/atoms/Footer';
import {
  SiteDisplayProvider,
  SiteNotice,
} from '@/components/layout/SiteDisplay';
import de from '../../../messages/de.json';

vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  usePathname: () => '/de',
  useRouter: () => ({ prefetch: vi.fn() }),
}));
afterEach(() => vi.unstubAllGlobals());

test('publishes footer overrides and English notice on locale pages, then removes expired copy in the same shell', async () => {
  const fetchSettings = vi.fn().mockResolvedValue(
    Response.json({
      notice: {
        language: 'en',
        message: '<b>Plain text</b>',
        endsAt: new Date(Date.now() + 1800).toISOString(),
        link: { target: 'cip1694', label: 'Read more' },
      },
      footerLinks: {
        cardano: 'https://cardano.org/governance',
        support: 'https://www.lidonation.com/help',
      },
    }),
  );
  vi.stubGlobal('fetch', fetchSettings);
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="de" messages={de} timeZone="UTC">
        <SiteDisplayProvider>
          <SiteNotice />
          <Footer />
        </SiteDisplayProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  const notice = await screen.findByText('<b>Plain text</b>');
  expect(notice.closest('[lang]')).toHaveAttribute('lang', 'en');
  expect(notice.querySelector('b')).toBeNull();
  expect(screen.getByRole('link', { name: 'Read more' })).toHaveAttribute(
    'href',
    '/de/learn/cip-1694',
  );
  expect(screen.getByRole('link', { name: 'Cardano' })).toHaveAttribute(
    'href',
    'https://cardano.org/governance',
  );
  expect(screen.getByRole('link', { name: 'Hilfe' })).toHaveAttribute(
    'href',
    'https://www.lidonation.com/help',
  );
  await waitFor(() => expect(notice).not.toBeInTheDocument(), {
    timeout: 3500,
  });
  fetchSettings.mockResolvedValue(new Response(null, { status: 503 }));
  await act(() => client.refetchQueries());
  await waitFor(() =>
    expect(screen.getByRole('link', { name: 'Cardano' })).toHaveAttribute(
      'href',
      'https://cardano.org',
    ),
  );
  expect(screen.queryByRole('link', { name: 'Hilfe' })).not.toBeInTheDocument();
});
