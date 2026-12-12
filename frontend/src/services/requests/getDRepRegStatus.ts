import axiosInstance from '../axiosInstance';

export const getDRepRegStatus = async (voterId: string, timeout?: number) => {
  const response = await axiosInstance.get(
    `/dreps/${voterId}/is-registered`,
    ...(timeout === undefined ? [] : [{ timeout }]),
  );
  return response.data;
};
