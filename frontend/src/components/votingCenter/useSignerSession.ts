import { useAuth } from '@/context/authContext';
import { AuthMethod } from '../../../types/auth';

/** Whether this visitor signed in with Cardano Signer; false outside an AuthProvider. */
export function useSignerSession() {
  try {
    return useAuth().activeProvider === AuthMethod.CARDANO_SIGNER;
  } catch {
    return false;
  }
}
