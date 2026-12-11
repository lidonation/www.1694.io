import type { ClaimedProfile } from '../../../types/api';
import axiosInstance from '../axiosInstance';

/** Profiles claimed by the signed-in stake, independent of the wallet's DRep key. */
export const getSessionClaimedProfiles = async () => {
  const response = await axiosInstance.get<ClaimedProfile[]>(
    '/dreps/my-claimed-profiles',
  );
  return response.data;
};
