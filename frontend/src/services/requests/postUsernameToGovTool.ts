import axiosInstance from '../axiosInstance';
import type { GovtoolStatus } from './govtoolSession';
export const postUsernameToGovTool = async (input: {
  govtoolUsername: string;
}) =>
  (await axiosInstance.put<GovtoolStatus>('auth/govtool/username', input)).data;
