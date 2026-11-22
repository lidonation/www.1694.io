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
import { SliderMenu } from '@/components/organisms/SliderMenu';

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  __esModule: true,
  usePathname: vi.fn(),
  useParams: () => ({ locale: 'de' }),
}));

vi.mock('@/hooks', () => ({
  useScreenDimension: () => ({ isMobile: true, screenWidth: 390 }),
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

vi.mock('@/components/molecules/VoltaireMenu', () => ({
  __esModule: true,
  default: () => <div />,
}));

vi.mock('@/components/molecules/DRepMenu', () => ({
  __esModule: true,
  default: () => <div />,
}));

vi.mock('@/constants', () => ({
  locales: { variants: ['en', 'de'] },
}));

const mockUsePathname = useNextPathname as MockedFunction<
  typeof useNextPathname
>;

const renderSliderMenu = () =>
  render(
    <NextIntlClientProvider locale="de" messages={{}}>
      <SliderMenu isOpen handleClose={() => {}} />
    </NextIntlClientProvider>,
  );

describe('SliderMenu CIP nav entry', () => {
  beforeEach(() => {
    mockUsePathname.mockReturnValue('/de');
  });

  it('renders a locale-qualified CIP link, never a bare /', () => {
    renderSliderMenu();
    const cip = screen.getByTestId('mobile-nav-cip-link');
    expect(cip).toHaveAttribute('href', '/de');
    expect(cip.getAttribute('href')).not.toBe('/');
  });
});
