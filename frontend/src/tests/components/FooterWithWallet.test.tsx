import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { bech32 } from 'bech32';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, test, vi } from 'vitest';
import { FooterWithWallet } from '@/components/layout/FooterWithWallet';
import messages from '../../../messages/en.json';

vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  usePathname: () => '/en',
  useRouter: () => ({ prefetch: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'clipboard');
});

const checked = '2026-12-15T10:00:00.000Z';
function fixture(network: 'preview' | 'mainnet') {
  const address = bech32.encode(
    network === 'mainnet' ? 'addr' : 'addr_test',
    bech32.toWords(
      Uint8Array.from([
        network === 'mainnet' ? 0x61 : 0x60,
        ...Array(28).fill(7),
      ]),
    ),
  );
  return {
    network,
    address,
    balance: {
      state: 'available',
      value: '900719925474099300001',
      observedAt: checked,
    },
    sponsorship: {
      state: 'available',
      value: { transactions: '17', feesLovelace: null },
      observedAt: checked,
    },
  };
}

function setup() {
  const client = new QueryClient();
  return function walletView(network: 'preview' | 'mainnet') {
    return (
      <QueryClientProvider client={client}>
        <NextIntlClientProvider messages={messages} locale="en" timeZone="UTC">
          <FooterWithWallet network={network} />
        </NextIntlClientProvider>
      </QueryClientProvider>
    );
  };
}

function donate() {
  fireEvent.click(screen.getByRole('button', { name: 'Donate to 1694.io' }));
  return within(screen.getByRole('dialog', { name: 'Donate to 1694.io' }));
}

test('shows the precise balance before opening Donate and copies only the visible network address', async () => {
  const preview = fixture('preview');
  const mainnet = fixture('mainnet');
  const request = vi.fn(async (url: string) =>
    Response.json(url.endsWith('/mainnet') ? mainnet : preview),
  );
  vi.stubGlobal('fetch', request);
  const copy = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: copy },
  });
  const footer = setup();
  const view = render(footer('preview'));
  expect(
    await screen.findByText('900,719,925,474,099.300001 ADA'),
  ).toBeVisible();
  expect(screen.getByText('Current balance · Cardano Preview')).toBeVisible();
  expect(screen.getByText('17')).toBeVisible();
  expect(screen.getAllByText('Unavailable')).toHaveLength(1);
  let dialog = donate();
  expect(dialog.getByText('Receiving network: Cardano Preview')).toBeVisible();
  expect(dialog.getByText(preview.address)).toBeVisible();
  fireEvent.click(dialog.getByRole('button', { name: 'Copy address' }));
  expect(await dialog.findByText('Address copied.')).toBeVisible();
  expect(copy).toHaveBeenLastCalledWith(preview.address);
  view.rerender(footer('mainnet'));
  expect(screen.queryByText(preview.address)).not.toBeInTheDocument();
  expect(screen.queryByText('Address copied.')).not.toBeInTheDocument();
  dialog = donate();
  expect(dialog.getByText('Receiving network: Cardano mainnet')).toBeVisible();
  expect(await dialog.findByText(mainnet.address)).toBeVisible();
  fireEvent.click(dialog.getByRole('button', { name: 'Copy address' }));
  await waitFor(() => expect(copy).toHaveBeenLastCalledWith(mainnet.address));
});

test('does not turn a failed refresh into zero or offer an unverified destination', async () => {
  const payload = { ...fixture('preview'), address: null };
  const request = vi.fn(async (url: string) =>
    url.endsWith('?refresh=1')
      ? new Response(null, { status: 503 })
      : Response.json(payload),
  );
  vi.stubGlobal('fetch', request);
  render(setup()('preview'));
  expect(
    await screen.findByText('900,719,925,474,099.300001 ADA'),
  ).toBeVisible();
  fireEvent.click(
    screen.getByRole('button', { name: 'Retry: Sponsorship wallet' }),
  );
  expect(
    await screen.findByText('Refresh failed. Please try again.'),
  ).toBeVisible();
  expect(screen.getByText('900,719,925,474,099.300001 ADA')).toBeVisible();
  const dialog = donate();
  expect(
    dialog.getByText(
      'No verified receiving address is available for this network.',
    ),
  ).toBeVisible();
  expect(
    dialog.queryByRole('button', { name: 'Copy address' }),
  ).not.toBeInTheDocument();
});
