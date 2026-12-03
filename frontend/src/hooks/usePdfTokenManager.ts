'use client';
import { isAxiosError } from 'axios';
import { getPdfChallenge } from '@/services/requests/getPdfChallenge';
import { loginUserToPdf } from '@/services/requests/loginUserToPdf';
import { getGovtoolStatus } from '@/services/requests/govtoolSession';
import { clearLegacyGovtoolStorage } from '@/auth/govtoolStorage';
import { sessionGeneration } from '@/auth/sessionState';
import { AuthMethod } from '../../types/auth';
import { ModalType, useModals, useWallet } from '@/context/globalContext';
import { useGlobalNotifications } from '@/context/globalNotificationContext';
import type { PollSigningProgress } from '@/lib/pollResponse';

export interface GovtoolLoginOptions {
  signal?: AbortSignal;
  onProgress?: (step: PollSigningProgress) => void;
  quiet?: boolean;
}
export const usePdfTokenManager = () => {
  const { signMessage } = useWallet();
  const { openModal } = useModals();
  const { addErrorAlert } = useGlobalNotifications();
  const validateAndRefreshToken = async () => {
    clearLegacyGovtoolStorage();
    try {
      const status = await getGovtoolStatus();
      return { tokenExists: status.authenticated && status.staySignedIn };
    } catch (error) {
      if (
        isAxiosError(error) &&
        ['govtool_sign_in_needed', 'govtool_rejected'].includes(
          error.response.data?.code,
        )
      )
        return { tokenExists: false };
      throw error;
    }
  };
  const performFullLogin = async (
    stakeKey: string,
    dRepId: string = null,
    isDRep = false,
    activeWallet: string,
    options: GovtoolLoginOptions = {},
  ) => {
    const generation = sessionGeneration();
    const current = () => {
      if (generation !== sessionGeneration() || options.signal?.aborted)
        throw new Error('Session changed or cancelled');
    };
    try {
      clearLegacyGovtoolStorage();
      const sign = async (identifier: string, type: PollSigningProgress) => {
        current();
        options.onProgress?.(type);
        const { message } = await getPdfChallenge({
          query: `?identifier=${encodeURIComponent(identifier)}`,
        });
        current();
        const signed = await signMessage(
          message,
          identifier,
          activeWallet === AuthMethod.HOT_WALLET,
          activeWallet === AuthMethod.CARDANO_SIGNER,
          [{ type, value: identifier }],
        );
        current();
        return loginUserToPdf({
          identifier,
          signedMessage: {
            key: signed.key,
            signature: signed.signature,
            expectedSignedMessage: message,
          },
        });
      };
      let status = await sign(stakeKey, 'stake');
      current();
      if (!status.user.govtool_username) {
        openModal(ModalType.USERNAME);
        return { userNameModalActive: true };
      }
      if (isDRep && dRepId) {
        status = await sign(dRepId, 'drep');
        current();
      }
      if (!status.staySignedIn) openModal(ModalType.SAVE_JWT, {});
      return { loginSuccess: true };
    } catch {
      if (!options.quiet)
        addErrorAlert('GovTool sign-in failed. Please try again.');
      return { loginFailed: true };
    }
  };
  const ensureAuthenticated = async (
    stakeKey: string,
    dRepId: string = null,
    isDRep = false,
    activeWallet: string,
    options: GovtoolLoginOptions = {},
  ) => {
    const generation = sessionGeneration();
    const result = await validateAndRefreshToken();
    if (generation !== sessionGeneration()) return { loginFailed: true };
    if (!result.tokenExists)
      return performFullLogin(stakeKey, dRepId, isDRep, activeWallet, options);
    return { loginSuccess: true };
  };
  return { validateAndRefreshToken, performFullLogin, ensureAuthenticated };
};
