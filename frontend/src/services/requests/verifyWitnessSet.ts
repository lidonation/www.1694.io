import axiosInstance from '../axiosInstance';

import { ClaimProof } from './claimProof';

export interface WitnessSetPayloadRequest {
  drepId: string;
  proof: ClaimProof;
}

export interface WitnessSetPayloadResponse {
  publicKeyMatch: boolean;
}
export const verifyWitnessSet = async (payload: WitnessSetPayloadRequest) => {
  const response = await axiosInstance.post('auth/witnesses/verify', payload);
  return response.data as WitnessSetPayloadResponse;
};
