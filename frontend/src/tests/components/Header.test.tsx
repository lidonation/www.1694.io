import React from 'react';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { usePathname as useNextPathname } from 'next/navigation';
import { Header } from '@/components/atoms/Header';

jest.mock('next/navigation', () => ({
  ...jest.requireActual('next/navigation'),
  __esModule: true,
  usePathname: jest.fn(),
  useParams: () => ({ locale: 'de' }),
}));

jest.mock('@/hooks', () => ({
  useScreenDimension: () => ({ isMobile: false, screenWidth: 1280 }),
}));

jest.mock('@/services/axiosInstance', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
    interceptors: { request: { use: jest.fn() }, response: { use: jest.fn() } },
  },
}));

jest.mock('@/context/globalContext', () => ({
  __esModule: true,
  useWallet: () => ({
    wallet: { isConnected: false, isConnecting: false },
  }),
  useModals: () => ({ openModal: jest.fn() }),
  ModalType: { LOGIN: 'LOGIN' },
}));

jest.mock('@/components/molecules', () => ({
  __esModule: true,
  WalletInfoCard: () => <div />,
}));

jest.mock(
  '@/components/molecules/WalletInfoCard',
  () => ({
    __esModule: true,
    WalletInfoCard: () => <div />,
  }),
  { virtual: true },
);

jest.mock('@/components/molecules/WalletConnectButton', () => ({
  __esModule: true,
  default: () => <button>Connect Wallet</button>,
}));

jest.mock('@/components/molecules/NotificationDrawer', () => ({
  __esModule: true,
  default: () => <div />,
}));

jest.mock('@/components/molecules/VoltaireMenu', () => ({
  __esModule: true,
  default: () => <div />,
}));

jest.mock('@/components/molecules/DRepMenu', () => ({
  __esModule: true,
  default: () => <div />,
}));

jest.mock('@/components/organisms/SliderMenu', () => ({
  __esModule: true,
  SliderMenu: () => <div />,
}));

jest.mock('@/constants', () => ({
  CONFIGURED_NETWORK_NAME: 'mainnet',
  locales: { variants: ['en', 'de'] },
}));

const mockUsePathname = useNextPathname as jest.MockedFunction<
  typeof useNextPathname
>;

const renderHeader = () =>
  render(
    <NextIntlClientProvider locale="de" messages={{}}>
      <Header />
    </NextIntlClientProvider>,
  );

describe('Header CIP nav entry', () => {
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
