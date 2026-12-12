import { authService } from '@/auth/authService';
import { addressBech32ToHex } from './cardano/address';

/** Rejection used when the person closes the dialog; callers stay silent on it. */
export const TRANSACTION_CANCELLED = 'Transaction cancelled';

/**
 * Guard failures raised before anything is sent. Each value is also a
 * `delegationReview` message key, so the dialog can say "Nothing was sent".
 */
export const REVIEW_GUARD_ERRORS = [
  'walletMismatch',
  'wrongNetwork',
  'sessionChanged',
  'signedTransactionMismatch',
  'transactionExpired',
] as const;

export type ReviewGuardError = (typeof REVIEW_GUARD_ERRORS)[number];

export function isReviewGuardError(value: unknown): value is ReviewGuardError {
  return (REVIEW_GUARD_ERRORS as readonly unknown[]).includes(value);
}

/** Stake address of the live sign-in, or null when nobody is signed in. */
export async function liveStakeAddress() {
  return authService.isConnected()
    ? ((await authService.getAccountInfo())?.stakeKeyBech32 ?? null)
    : null;
}

export async function assertTransactionWallet(
  wallet: {
    getNetworkId: () => Promise<number>;
    getRewardAddresses: () => Promise<string[]>;
  },
  expectedStakeAddress: string,
  currentStakeAddress: () => Promise<string | null | undefined>,
  expectedNetwork: number,
) {
  if (
    !expectedStakeAddress ||
    (await currentStakeAddress()) !== expectedStakeAddress
  )
    throw new Error('sessionChanged');
  if ((await wallet.getNetworkId()) !== expectedNetwork)
    throw new Error('wrongNetwork');
  const rewards = await wallet.getRewardAddresses();
  const expectedHex = addressBech32ToHex(expectedStakeAddress).toLowerCase();
  if (
    !rewards.some((address) => {
      try {
        return (
          (address.startsWith('stake')
            ? addressBech32ToHex(address)
            : address
          ).toLowerCase() === expectedHex
        );
      } catch {
        return false;
      }
    })
  )
    throw new Error('walletMismatch');
  if ((await currentStakeAddress()) !== expectedStakeAddress)
    throw new Error('sessionChanged');
}
