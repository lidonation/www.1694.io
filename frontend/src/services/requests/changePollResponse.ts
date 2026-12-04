import axiosInstance from '../axiosInstance';
export const changePollResponse = async (proposalId: string, choice: boolean) =>
  (
    await axiosInstance.put(`/actions-proposals/${proposalId}/poll/votes`, {
      data: { vote_result: choice },
    })
  ).data;
export const withdrawPollResponse = async (proposalId: string) =>
  (await axiosInstance.delete(`/actions-proposals/${proposalId}/poll/votes`))
    .data;
