'use client';
import { lovelaceAdaValue } from '@/lib/valueFormatters';
import { AdaAmount } from '@/components/formatting/Values';
import { useWallet } from '@/context/globalContext';
import { useScreenDimension } from '@/hooks';
import { shortenAddress } from '@/lib';
import { Box, Typography } from '@mui/material';

export const ConnectedWalletCard = () => {
  const {
    wallet: { stakeKeyBech32, balance },
  } = useWallet();
  const { isMobile, screenWidth } = useScreenDimension();
  return (
    <Box
      className="divide-x-2 divide-white text-white"
      sx={{
        display: 'flex',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}
    >
      <Box className="px-1" sx={{ alignItems: 'center', display: 'flex' }}>
        {screenWidth >= 1024 ? (
          <Typography
            className="mr-1 text-xs tracking-wide"
            sx={{
              fontSize: '0.75rem',
              fontWeight: 300,
              marginRight: '0.125rem',
            }}
          >
            Wallet:
          </Typography>
        ) : (
          <Box className="mr-1">
            <img src="/svgs/wallet.svg" alt="wallet icon" />
          </Box>
        )}
        {stakeKeyBech32 ? (
          <Typography
            className="text-xs tracking-wide text-gray-300 uppercase"
            sx={{ fontWeight: 600, fontSize: '0.75rem' }}
          >
            {shortenAddress(stakeKeyBech32, 5)}
          </Typography>
        ) : (
          <Typography
            className="text-xs tracking-wide text-gray-300 uppercase"
            sx={{ fontWeight: 600, fontSize: '0.75rem' }}
          >
            --
          </Typography>
        )}
      </Box>
      <Box className="px-1" sx={{ alignItems: 'center', display: 'flex' }}>
        {screenWidth >= 1024 && (
          <Typography
            className="mr-1 text-xs tracking-wide"
            sx={{
              fontWeight: 300,
              fontSize: '0.75rem',
              marginRight: '0.25rem',
            }}
          >
            Voting Power:
          </Typography>
        )}
        {balance ? (
          <Typography
            className="text-xs tracking-wide text-gray-300"
            sx={{ fontWeight: 600, fontSize: '0.75rem' }}
          >
            <AdaAmount value={lovelaceAdaValue(balance)} context="headline" />
          </Typography>
        ) : (
          <Typography
            className="text-xs tracking-wide text-gray-300 uppercase"
            sx={{ fontWeight: 600, fontSize: '0.75rem' }}
          >
            --
          </Typography>
        )}
      </Box>
    </Box>
  );
};
