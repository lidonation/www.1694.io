import type { TreasuryNetwork } from './treasury-history.types';

export type DonorNameSource =
  | { drepProfileId: number; entityId?: never }
  | { entityId: string; drepProfileId?: never };
export type DonorNameMethod = 'signed_message' | 'signed_message_offline';
export type DonorNameRemoval = 'removed_by_holder' | 'replaced' | 'claim_ended';
export interface DonationWallet {
  network: TreasuryNetwork;
  reference: string;
  stakeAddress: string;
}
/** Internal storage input, accepted only after the caller verifies a fresh naming proof. */
export type ProvedDonorName = DonationWallet & {
  source: DonorNameSource;
  method: DonorNameMethod;
  provedAt: Date;
  challengeId: string;
};
/** Live pointers only; readers resolve the current profile/entity name, never a saved label. */
export interface LiveDonorName extends DonationWallet {
  id: string;
  drepProfileId: number | null;
  entityId: string | null;
  method: DonorNameMethod;
  provedAt: Date;
}
