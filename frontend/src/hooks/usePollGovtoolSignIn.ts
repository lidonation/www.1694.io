'use client';
import { useWallet } from '@/context/globalContext';
import { getGovtoolStatus } from '@/services/requests/govtoolSession';
import { usePdfTokenManager } from './usePdfTokenManager';
import { PollResponseError, type PollEligibility } from '@/lib/pollResponse';
import type { PollSigningProgress } from '@/components/proposals/PollResponse';

// Wallet key candidates are only proof-collection inputs, never eligibility or display authority.
export function usePollGovtoolSignIn() {
  const { wallet, activeWallet } = useWallet();
  const { performFullLogin } = usePdfTokenManager();
  return async (
    eligibility: PollEligibility,
    onProgress: (step: PollSigningProgress) => void,
    signal: AbortSignal,
  ) => {
    const stakeKey = eligibility.signing?.stakeKey;
    if (!stakeKey) throw new PollResponseError('ended');
    if (eligibility.drepId) {
      try {
        if ((await getGovtoolStatus()).authenticated) return;
      } catch {
        /* Re-enter proof collection when refresh is no longer available. */
      }
      if (signal.aborted) throw new PollResponseError('declined');
    }
    const keyCandidate = eligibility.signing?.drepId ?? wallet.dRepId;
    const result = await performFullLogin(
      stakeKey,
      keyCandidate,
      !!keyCandidate,
      activeWallet,
      { signal, onProgress, quiet: true },
    );
    if (signal.aborted || !result.loginSuccess)
      throw new PollResponseError('declined');
  };
}
