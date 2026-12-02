import axiosInstance from '../axiosInstance';

export const getActionProposal = async (id: number | string) => {
  const family = /^\d+$/.test(String(id)) ? '' : 'records/';
  const response = await axiosInstance.get(
    `/actions-proposals/${family}${encodeURIComponent(String(id))}`,
  );
  return response.data;
};
