import type { OAuthProvider } from '@/models/oauth';
import axiosInstance from '../axiosInstance';
export const getOAuthProviders = async () =>
  (await axiosInstance.get<OAuthProvider[]>('auth/oauth/providers')).data;
