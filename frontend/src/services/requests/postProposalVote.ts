import axiosInstance from '../axiosInstance';

export const postProposalVote = async (
  proposalId: string | number,
  voteData: { bd_poll_id: string; vote_result: boolean },
) => {
  const response = await axiosInstance.post(
    `/actions-proposals/${proposalId}/poll/votes`,
    {
      data: {
        bd_poll_id: voteData.bd_poll_id,
        vote_result: voteData.vote_result,
      },
    },
  );
  return response.data;
};
