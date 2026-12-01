import { it, expect, vi } from 'vitest';
import axios from '@/services/axiosInstance';
import { postProposalComment } from '@/services/requests/postProposalComment';
import { postProposalVote } from '@/services/requests/postProposalVote';
vi.mock('@/services/axiosInstance', () => ({
  default: { post: vi.fn(async () => ({ data: { ok: true } })) },
}));
it('does not send author, proposal or power hints in discussion bodies', async () => {
  const comment = {
    comment_text: ' source ',
    comment_parent_id: '3',
    drep_id: 'B',
    bd_proposal_id: '999',
  };
  await postProposalComment(1, comment);
  expect(axios.post).toHaveBeenLastCalledWith('/actions-proposals/1/comments', {
    data: { comment_text: ' source ', comment_parent_id: '3' },
  });
  const vote = {
    bd_poll_id: '2',
    vote_result: true,
    drep_id: 'B',
    drep_voting_power: '999',
  };
  await postProposalVote(1, vote);
  expect(axios.post).toHaveBeenLastCalledWith(
    '/actions-proposals/1/poll/votes',
    { data: { bd_poll_id: '2', vote_result: true } },
  );
});
