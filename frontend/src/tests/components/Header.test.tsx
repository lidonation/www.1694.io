import {
  describe,
  it,
  expect,
  beforeEach,
  vi,
  type MockedFunction,
} from 'vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { usePathname as useNextPathname } from 'next/navigation';
import { Header } from '@/components/atoms/Header';

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  __esModule: true,
  usePathname: vi.fn(),
  useParams: () => ({ locale: 'de' }),
}));

vi.mock('@/hooks', () => ({
  useScreenDimension: () => ({ isMobile: false, screenWidth: 1280 }),
}));

vi.mock('@/services/axiosInstance', () => ({
  __esModule: true,
  default: {
    get: vi.fn(),
    post: vi.fn(),
    interceptors: { request: { use: vi.fn() }, response: { use: vi.fn() } },
  },
}));

vi.mock('@/context/globalContext', () => ({
  __esModule: true,
  useWallet: () => ({
    wallet: { isConnected: false, isConnecting: false },
  }),
  useModals: () => ({ openModal: vi.fn() }),
  ModalType: { LOGIN: 'LOGIN' },
}));

vi.mock('@/components/molecules', () => ({
  __esModule: true,
  WalletInfoCard: () => <div />,
}));

vi.mock('@/components/molecules/WalletInfoCard', () => ({
  __esModule: true,
  WalletInfoCard: () => <div />,
}));

vi.mock('@/components/molecules/WalletConnectButton', () => ({
  __esModule: true,
  default: () => <button>Connect Wallet</button>,
}));

vi.mock('@/components/molecules/NotificationDrawer', () => ({
  __esModule: true,
  default: () => <div />,
}));

vi.mock('@/components/molecules/VoltaireMenu', () => ({
  __esModule: true,
  default: () => <div />,
}));

vi.mock('@/components/molecules/DRepMenu', () => ({
  __esModule: true,
  default: () => <div />,
}));

vi.mock('@/components/organisms/SliderMenu', () => ({
  __esModule: true,
  SliderMenu: () => <div />,
}));

vi.mock('@/constants', () => ({
  CONFIGURED_NETWORK_NAME: 'mainnet',
  locales: { variants: ['en', 'de'] },
}));

const mockUsePathname = useNextPathname as MockedFunction<
  typeof useNextPathname
>;

const renderHeader = () =>
  render(
    <NextIntlClientProvider locale="de" messages={{}}>
      <Header />
    </NextIntlClientProvider>,
  );

describe('Header CIP nav entry', () => {
  it('uses the network-independent Ledger wordmark for the home link', () => {
    renderHeader();
    const logo = screen.getByRole('img', { name: '1694.io' });
    expect(logo.tagName.toLowerCase()).toBe('svg');
    expect(logo.closest('a')).toHaveAttribute('href', '/de');
    expect(screen.queryByAltText('1694 logo')).not.toBeInTheDocument();
  });
  beforeEach(() => {
    mockUsePathname.mockReturnValue('/de');
  });

  it('renders a locale-qualified CIP link, never a bare /', () => {
    renderHeader();
    const cip = screen.getByTestId('nav-cip-link');
    expect(cip).toHaveAttribute('href', '/de');
    expect(cip.getAttribute('href')).not.toBe('/');
  });

  it('keeps every internal link inside the active locale', () => {
    renderHeader();
    const links = screen
      .getAllByRole('link')
      .map((a) => a.getAttribute('href') ?? '');
    const internal = links.filter((href) => href.startsWith('/'));
    expect(internal.length).toBeGreaterThan(0);
    internal.forEach((href) => {
      expect(href.startsWith('/de')).toBe(true);
    });
  });

  it('marks CIP active on the /de locale root', () => {
    renderHeader();
    expect(screen.getByTestId('nav-cip-link')).toHaveClass('text-orange-500');
  });
});
