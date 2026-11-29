import axiosInstance from '../axiosInstance';
import type { GovernanceTally } from '../../../types/governance-tally';

/** Canonical proposal detail; the only proposal read that carries tallies. */
export const getProposalTally = async (id: string) => {
  const response = await axiosInstance.get<GovernanceTally>(
    `proposals/${encodeURIComponent(id)}`,
  );
  return response.data;
};
