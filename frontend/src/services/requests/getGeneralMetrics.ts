import axiosInstance from '../axiosInstance';

export const getMetrics = async (scope?: 'directory') => {
  const response = scope
    ? await axiosInstance.get('misc/metrics', {
        params: new URLSearchParams({ scope }),
      })
    : await axiosInstance.get('misc/metrics');
  return response.data;
};
