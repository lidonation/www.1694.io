'use client';
import React, { useState } from 'react';
import WalletConnectButton from '@/components/molecules/WalletConnectButton';
import { WalletInfoCard } from '@/components/molecules';
import { Link } from '@/navigation';
import { usePathname } from '@/navigation';
import { useScreenDimension } from '@/hooks';
import VoltaireMenu from '../molecules/VoltaireMenu';
import DRepMenu from '../molecules/DRepMenu';
import { SliderMenu } from '../organisms/SliderMenu';
import NotificationDrawer from '@/components/molecules/NotificationDrawer';
import { Logo } from '@/components/ui/Logo';
import { ModalType, useModals, useWallet } from '@/context/globalContext';

const Header = () => {
  const {
    wallet: { isConnected, isConnecting },
  } = useWallet();
  const { openModal } = useModals();
  const { isMobile } = useScreenDimension();
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const pathname = usePathname();
  const activeLink = pathname;

  return (
    <header className="bg-surface-raised/50 w-full">
      <div className="base_container flex shrink-0 flex-row items-center justify-between py-6">
        <Link href="/">
          <Logo size={isMobile ? 24 : 32} />
        </Link>
        <div className="flex shrink-0 items-center gap-3 text-sm font-bold text-nowrap">
          {!isMobile && (
            <div className="flex flex-row items-center gap-6">
              <Link
                href="/"
                data-testid="nav-cip-link"
                className={`${
                  activeLink === '/' ? 'text-orange-500' : 'text-gray-800'
                }`}
              >
                CIP
              </Link>

              <DRepMenu />
              <Link
                href={'/proposals'}
                className={`${
                  !!activeLink && activeLink.includes('proposals')
                    ? 'text-orange-500'
                    : 'text-gray-800'
                }`}
              >
                Proposals
              </Link>

              <VoltaireMenu />
            </div>
          )}
          <div>
            {!isConnected ? (
              <WalletConnectButton
                test_name={'header'}
                isConnecting={isConnecting}
                handleConnect={() => {
                  openModal(ModalType.LOGIN);
                }}
              />
            ) : (
              <WalletInfoCard test_name={'header'} />
            )}
          </div>
          {!isMobile && <NotificationDrawer />}
          {isMobile && (
            <div
              className="cursor-pointer"
              onClick={() => setIsMobileDrawerOpen(true)}
            >
              <img src="/svgs/drawer-icon.svg" alt="Drawer" />
            </div>
          )}
          {isMobileDrawerOpen && (
            <SliderMenu
              isOpen={isMobileDrawerOpen}
              handleClose={() => setIsMobileDrawerOpen(false)}
            />
          )}
        </div>
      </div>
    </header>
  );
};

export { Header };
