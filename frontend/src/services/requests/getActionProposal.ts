import axiosInstance from '../axiosInstance';
import { isNumericProposalId } from '@/lib/cycleProposalList';

export const getActionProposal = async (id: number | string) => {
  const route = isNumericProposalId(String(id)) ? '' : 'records/';
  const response = await axiosInstance.get(
    `/actions-proposals/${route}${encodeURIComponent(String(id))}`,
  );
  return response.data;
};
