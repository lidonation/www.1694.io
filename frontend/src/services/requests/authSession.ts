import { endSession } from '@/auth/sessionState';
import axiosInstance from '../axiosInstance';
import type { SessionInfo } from '../../../types/auth';

/**
 * Null when the browser sends no session cookie: never signed in, signed out in
 * another tab, or expired. A sign-in this page still shows ends with it, as it
 * does on a 401 for a cookie the API refuses.
 */
export async function getAuthSession(): Promise<SessionInfo | null> {
  const response = await axiosInstance.get<SessionInfo | ''>('/auth/session');
  if (response.data) return response.data;
  endSession(response.config.sessionGeneration ?? null);
  return null;
}

export async function logoutSession(): Promise<void> {
  await axiosInstance.post('/auth/logout');
}
