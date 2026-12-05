import type { TreasuryDonation, TreasuryDonorWallet } from './treasury.types';

export type DonorLineProps =
  | {
      wallet: TreasuryDonorWallet;
      depositKind?: never;
      onName?: (wallet: TreasuryDonorWallet) => void;
      /** The line as it will read, inside a naming dialog: no copy, link or reader actions; an empty `provedAt` is not proved yet. */
      preview?: boolean;
    }
  | {
      wallet?: never;
      depositKind: TreasuryDonation['depositKind'];
      onName?: never;
      preview?: never;
    };

export interface DonationRowsProps {
  rows: TreasuryDonation[];
  onName?: (wallet: TreasuryDonorWallet, row: TreasuryDonation) => void;
  onClaim?: (row: TreasuryDonation) => void;
}
