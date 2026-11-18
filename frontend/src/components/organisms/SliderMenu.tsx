'use client';
import React, { useEffect, useState } from 'react';
import { Box, Drawer, Grid, IconButton } from '@mui/material';
import { Link } from '@/navigation';
import { usePathname } from '@/navigation';
import { Background } from '../atoms/Background';
import WalletConnectButton from '@/components/molecules/WalletConnectButton';
import { WalletInfoCard } from '@/components/molecules';
import VoltaireMenu from '../molecules/VoltaireMenu';
import DRepMenu from '../molecules/DRepMenu';
import { useScreenDimension } from '@/hooks';
import { ModalType, useModals, useWallet } from '@/context/globalContext';

interface SliderMenuProps {
  isOpen: boolean;
  handleClose: () => void;
}

const DRAWER_PADDING = 2;
const CALCULATED_DRAWER_PADDING = DRAWER_PADDING * 8 * 2;

export const SliderMenu = ({ isOpen, handleClose }: SliderMenuProps) => {
  const {
    wallet: { isConnected, isConnecting },
  } = useWallet();
  const { openModal } = useModals();
  const { screenWidth } = useScreenDimension();
  const pathname = usePathname();
  const activeLink = pathname;
  const [currentPath] = useState(pathname);

  // Navigating away closes the open menu.
  useEffect(() => {
    if (isOpen && pathname !== currentPath) {
      handleClose();
    }
  }, [pathname]);

  return (
    <Drawer anchor="right" onClose={handleClose} open={isOpen}>
      <Background>
        <Box
          sx={{
            flex: 1,
            px: DRAWER_PADDING,
            pb: 3,
            display: 'flex',
            flexDirection: 'column',
            height: '100%',
          }}
        >
          <Box sx={{ flex: 1 }}>
            <Box
              sx={{
                display: 'flex',
                flex: 1,
                justifyContent: 'space-between',
                py: 3,
                width: screenWidth - CALCULATED_DRAWER_PADDING,
              }}
            >
              <IconButton
                data-testid="close-drawer-button"
                onClick={handleClose}
                sx={{ padding: 0 }}
              >
                <img src={'/svgs/close.svg'} alt="Close" />
              </IconButton>
            </Box>
            <Grid
              container
              className="flex flex-col items-center text-center"
              sx={{ flexDirection: 'column', rowGap: 4, mt: 6 }}
            >
              <Grid>
                {!isConnected ? (
                  <WalletConnectButton
                    test_name={'mobile-menu'}
                    isConnecting={isConnecting}
                    handleConnect={() => {
                      openModal(ModalType.LOGIN);
                    }}
                  />
                ) : (
                  <WalletInfoCard test_name={'mobile-menu'} />
                )}
              </Grid>
              <Grid>
                <Link
                  href="/"
                  data-testid="mobile-nav-cip-link"
                  className={`${
                    activeLink === '/' ? 'text-orange-500' : 'text-gray-800'
                  }`}
                >
                  CIP
                </Link>
              </Grid>
              <Grid>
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
              </Grid>
              <Grid>
                <DRepMenu />
              </Grid>
              <Grid>
                <VoltaireMenu />
              </Grid>
              {/* <Grid item>
                <div className="cursor-pointer">
                  <img src="/svgs/bell.svg" alt="Notifications" />
                </div>
              </Grid> */}
            </Grid>
          </Box>
        </Box>
      </Background>
    </Drawer>
  );
};
