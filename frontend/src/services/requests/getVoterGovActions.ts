import type { VoterGovActions } from '../../../types/api';
import axiosInstance from '../axiosInstance';

export const getVoterGovActions = async (
  voterIdentity: string,
  page?: number,
  drep?: string,
  perPage?: number,
  signal?: AbortSignal,
): Promise<VoterGovActions> => {
  const params = new URLSearchParams();
  if (page !== undefined) params.set('page', String(page));
  if (perPage !== undefined) params.set('perPage', String(perPage));
  // A blank filter means no filter; the API rejects an empty value.
  if (drep) params.set('drep', drep);
  const response = await axiosInstance.get<VoterGovActions>(
    `/voters/${encodeURIComponent(voterIdentity)}/governance-actions`,
    { params, signal },
  );
  return response.data;
};
