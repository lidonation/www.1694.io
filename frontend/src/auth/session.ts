import { jwtDecode, JwtPayload } from 'jwt-decode';
import { LOGIN_TOKEN_1694 } from '@/constants/storage';
import { getItemFromLocalStorage } from '@/lib/localStorage';

export function getSessionToken(): string | null {
  const token = getItemFromLocalStorage(LOGIN_TOKEN_1694);
  if (typeof token !== 'string') return null;
  try {
    const payload = jwtDecode<JwtPayload & { sessionVersion?: number }>(token);
    return payload.sessionVersion === 1 && payload.exp > Date.now() / 1000
      ? token
      : null;
  } catch {
    return null;
  }
}
