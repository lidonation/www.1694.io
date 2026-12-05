import type { TreasuryDonation, TreasuryDonorWallet } from './treasury.types';

export type DonorLineProps =
  | {
      wallet: TreasuryDonorWallet;
      depositKind?: never;
      onName?: (wallet: TreasuryDonorWallet) => void;
    }
  | {
      wallet?: never;
      depositKind: TreasuryDonation['depositKind'];
      onName?: never;
    };

export interface DonationRowsProps {
  rows: TreasuryDonation[];
  onName?: (wallet: TreasuryDonorWallet, row: TreasuryDonation) => void;
  onClaim?: (row: TreasuryDonation) => void;
}
