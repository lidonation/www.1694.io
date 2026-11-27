'use client';

import { Button } from '@ui-sdk/react/button';
import { focusRing } from '../ui/classes';

export interface GovernanceWallet {
  id: string;
  name: string;
  icon: string;
}

export function findGovernanceWallets(): GovernanceWallet[] {
  if (typeof window === 'undefined') return [];
  const names = new Set<string>();
  return Object.entries(window.cardano ?? {}).flatMap(([id, wallet]) => {
    if (
      !wallet ||
      !wallet.name ||
      !wallet.icon ||
      !Array.isArray(wallet.supportedExtensions) ||
      !wallet.supportedExtensions.some((extension) => extension?.cip === 95) ||
      names.has(wallet.name)
    )
      return [];
    names.add(wallet.name);
    return [{ id, name: wallet.name, icon: wallet.icon }];
  });
}

export function WalletRow({
  wallet,
  onSelect,
  disabled,
}: {
  wallet: GovernanceWallet;
  onSelect: (wallet: GovernanceWallet) => void;
  disabled?: boolean;
}) {
  return (
    <Button
      disabled={disabled}
      onClick={() => onSelect(wallet)}
      className={`border-border-control bg-surface-raised text-text-primary ui-hover:bg-surface-sunken flex min-h-14 w-full cursor-pointer items-center gap-4 rounded-lg border px-4 py-3 text-start ${focusRing}`}
    >
      <img
        src={wallet.icon}
        alt=""
        width={24}
        height={24}
        className="size-6 shrink-0"
      />
      <span className="type-body-strong min-w-0 wrap-anywhere">
        {wallet.name}
      </span>
    </Button>
  );
}
