import axiosInstance from '../axiosInstance';

export interface GovtoolStatus {
  authenticated: boolean;
  staySignedIn: boolean;
  user: { govtool_username: string | null };
}
export const getGovtoolStatus = async () =>
  (await axiosInstance.get<GovtoolStatus>('auth/govtool/status')).data;
export const keepGovtoolSignin = async () =>
  (
    await axiosInstance.post<GovtoolStatus>('auth/govtool/consent', {
      staySignedIn: true,
    })
  ).data;
export const discardGovtoolSignin = async () =>
  (await axiosInstance.delete<GovtoolStatus>('auth/govtool')).data;
