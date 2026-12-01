import axiosInstance from '../axiosInstance';
import type { GovtoolStatus } from './govtoolSession';
export const loginUserToPdf = async (input: {
  identifier: string;
  signedMessage: {
    key: string;
    signature: string;
    expectedSignedMessage: string;
  };
}) =>
  (await axiosInstance.post<GovtoolStatus>('auth/govtool/login', input)).data;
