import axiosInstance from '../axiosInstance';
import type { GovtoolStatus } from './govtoolSession';
export const getRefreshToken = async () =>
  (await axiosInstance.post<GovtoolStatus>('auth/govtool/refresh')).data;
