import { clearLegacyGovtoolStorage } from './govtoolStorage';
import { AuthMethod as ExtendedAuthMethod } from '../../types/auth';
import { authService } from './authService';
import { CardanoMeshProvider } from './providers/cardanoMeshProvider';
import { CardanoSignerProvider } from './providers/cardanoSignerProvider';
import { deleteItemFromIndexedDB } from '@/lib/indexedDb';
import { clearLegacyProfileDrafts } from '@/lib/profileDraft';
import { removeExpiredTextDrafts } from '@/lib/textDraft';
import { LOGIN_FILE_LS_KEY } from '@/lib/localStorage';
import { LOGIN_TOKEN_1694 } from '@/constants/storage';

/**
 * Initialize the authentication service with providers
 * @returns Initialized authentication service
 */
export function initializeAuthentication() {
  if (typeof window === 'undefined') return authService;
  clearLegacyGovtoolStorage();

  for (const storageName of ['localStorage', 'sessionStorage'] as const) {
    try {
      window[storageName].removeItem(LOGIN_TOKEN_1694);
    } catch {
      // Storage may be disabled; cookie authentication does not need it.
    }
  }

  // Retired reusable login files must not stay in the browser.
  void deleteItemFromIndexedDB(LOGIN_FILE_LS_KEY).catch(() => undefined);
  void clearLegacyProfileDrafts();
  void removeExpiredTextDrafts();

  authService.registerProvider(
    ExtendedAuthMethod.HOT_WALLET,
    new CardanoMeshProvider(),
  );

  authService.registerProvider(
    ExtendedAuthMethod.CARDANO_SIGNER,
    new CardanoSignerProvider(),
  );

  return authService;
}
