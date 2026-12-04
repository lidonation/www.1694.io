import axiosInstance from '../axiosInstance';

export const postProposalComment = async (
  id: string | number,
  commentData: { comment_text: string; comment_parent_id?: string | number },
) => {
  const response = await axiosInstance.post(
    `/actions-proposals/${id}/comments`,
    {
      data: {
        comment_text: commentData.comment_text,
        ...(commentData.comment_parent_id !== undefined
          ? { comment_parent_id: commentData.comment_parent_id }
          : {}),
      },
    },
  );
  return response.data;
};
