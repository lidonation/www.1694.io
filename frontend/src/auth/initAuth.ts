import { AuthMethod as ExtendedAuthMethod } from '../../types/auth';
import { authService } from './authService';
import { CardanoMeshProvider } from './providers/cardanoMeshProvider';
import { CardanoSignerProvider } from './providers/cardanoSignerProvider';
import { deleteItemFromIndexedDB } from '@/lib/indexedDb';
import { LOGIN_FILE_LS_KEY } from '@/lib/localStorage';

/**
 * Initialize the authentication service with providers
 * @returns Initialized authentication service
 */
export function initializeAuthentication() {
  if (typeof window === 'undefined') return authService;

  // Retired reusable login files must not stay in the browser.
  void deleteItemFromIndexedDB(LOGIN_FILE_LS_KEY).catch(() => undefined);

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
