import axiosInstance from '../axiosInstance';

export const postRemoveComment = async (
  parentId: number,
  parentEntity: string,
  id: number,
) => {
  const response = await axiosInstance.post(
    `/comments/${parentId}/${parentEntity}/remove`,
    { id },
  );
  return response.data;
};
