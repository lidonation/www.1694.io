'use client';

import { useWallet } from '@/context/globalContext';
import { AccountMenuProvider } from '@/context/accountMenuContext';
import { WalletDropdown } from './WalletDropdown';

type WalletInfoCardProps = { test_name: string };

export const WalletInfoCard = ({ test_name }: WalletInfoCardProps) => {
  const {
    wallet: { isConnected },
  } = useWallet();
  if (!isConnected) return null;
  return (
    <AccountMenuProvider>
      <div data-testid={`${test_name}-wallet-info-card`}>
        <WalletDropdown />
      </div>
    </AccountMenuProvider>
  );
};
