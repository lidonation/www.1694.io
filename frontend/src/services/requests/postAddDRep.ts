import axiosInstance from '../axiosInstance';
import type { ClaimDrepRequest } from './claimProof';

export const postNewDRep = async (claim: ClaimDrepRequest) => {
  const response = await axiosInstance.post(`/dreps/new`, claim);
  return response.data;
};
