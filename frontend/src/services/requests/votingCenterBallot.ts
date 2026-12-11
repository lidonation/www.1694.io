import { z } from 'zod';
import axiosInstance from '@/services/axiosInstance';
import { choice } from './votingCenter';

const entry = z.object({
  action: z.string(),
  choice,
  rationale: z.object({ url: z.string(), hash: z.string() }).nullable(),
  includeSurvey: z.boolean(),
  inBallot: z.boolean(),
  removedReason: z
    .enum(['closed', 'enacted', 'dropped', 'draft_deleted'])
    .nullable(),
});
const ballot = z.object({ entries: z.array(entry) });
export type BallotEntry = z.infer<typeof entry>;
export type BallotChoice = Omit<BallotEntry, 'action' | 'removedReason'>;
const path = '/voting-center/ballot';
export async function readBallot(credential: string, signal?: AbortSignal) {
  const { data } = await axiosInstance.get(path, {
    signal,
    params: { credential },
  });
  return ballot.parse(data);
}
export async function writeBallot(
  credential: string,
  action: string,
  value: BallotChoice,
) {
  const { data } = await axiosInstance.put(
    `${path}/${encodeURIComponent(action)}`,
    value,
    { params: { credential } },
  );
  return ballot.parse(data);
}

export async function removeBallotVote(
  credential: string,
  action: string,
  expected: BallotChoice,
) {
  const { data } = await axiosInstance.post(
    `${path}/${encodeURIComponent(action)}/remove`,
    {
      choice: expected.choice,
      rationale: expected.rationale,
      includeSurvey: expected.includeSurvey,
      inBallot: expected.inBallot,
    },
    { params: { credential } },
  );
  return ballot.parse(data);
}
