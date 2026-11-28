import axiosInstance from '../axiosInstance';
import type { SessionInfo } from '../../../types/auth';

export async function getAuthSession(): Promise<SessionInfo> {
  const response = await axiosInstance.get<SessionInfo>('/auth/session');
  return response.data;
}

export async function logoutSession(): Promise<void> {
  await axiosInstance.post('/auth/logout');
}
