'use client';

import { useRef, useState } from 'react';
import { accountDestinations } from '@/components/layout/header.types';
import { useAuth } from '@/context/authContext';
import { DonationRows } from './DonationRows';
import { NameDonationDialog } from './NameDonationDialog';
import { RemoveDonorNameDialog } from './RemoveDonorNameDialog';
import type { TreasuryDonation, TreasuryDonorWallet } from './treasury.types';

type Open =
  | { kind: 'name'; row: TreasuryDonation }
  | { kind: 'remove'; row: TreasuryDonation; wallet: TreasuryDonorWallet };

/** The Donations table with "Is this yours?", "Add your name" and "Manage your name" wired to their dialogs. */
export function DonationNaming({ rows }: { rows: TreasuryDonation[] }) {
  const { pendingIntent, takeIntent, isAuthenticated } = useAuth();
  const [open, setOpen] = useState<Open | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const show = (next: Open) => {
    opener.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    if (pendingIntent?.kind === 'name-donation') takeIntent('name-donation');
    setOpen(next);
  };
  // After "Sign in" the dialog reopens on the same donation until it is closed.
  const intended =
    isAuthenticated && pendingIntent?.kind === 'name-donation'
      ? rows.find((row) => row.reference === pendingIntent.reference)
      : undefined;
  const active: Open | null =
    open ?? (intended ? { kind: 'name', row: intended } : null);
  const finalFocus = () =>
    opener.current?.isConnected ? opener.current : null;
  const close = () => {
    if (!open) takeIntent('name-donation');
    setOpen(null);
  };
  return (
    <>
      <DonationRows
        rows={rows}
        onClaim={(row) => show({ kind: 'name', row })}
        onName={(wallet, row) =>
          show(
            wallet.name
              ? { kind: 'remove', row, wallet }
              : { kind: 'name', row },
          )
        }
      />
      {active?.kind === 'name' ? (
        <NameDonationDialog
          key={active.row.reference}
          row={active.row}
          myDonationsHref={accountDestinations.myDonations}
          onClose={close}
          finalFocus={finalFocus}
        />
      ) : null}
      {open?.kind === 'remove' && open.wallet.name ? (
        <RemoveDonorNameDialog
          key={open.row.reference}
          donation={{
            reference: open.row.reference,
            transaction: open.row.transaction,
            amount: open.row.amount,
            date: open.row.occurredAt,
          }}
          name={open.wallet.name.text}
          address={open.wallet.address}
          onClose={close}
          finalFocus={finalFocus}
        />
      ) : null}
    </>
  );
}
