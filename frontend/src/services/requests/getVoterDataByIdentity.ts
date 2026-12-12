import type { VoterData } from '../../../types/api';
import axiosInstance from '../axiosInstance';

export const getVoterDataByIdentity = async ({
  voterIdentity,
}: {
  voterIdentity: string;
}) => {
  const response = await axiosInstance.get<VoterData | null>(
    `/voters/${voterIdentity}`,
  );
  return response.data;
};
