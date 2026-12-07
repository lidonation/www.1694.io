import { z } from 'zod';
import type { FeeChoice, FeeDraft } from '@/lib/cardano/votingCenterFees';
import type { RationaleDraft } from '@/lib/votingCenterRationale.types';
import axiosInstance from '@/services/axiosInstance';
import type { Choice } from './votingCenter';

const survey = z.object({
  txHash: z.string().regex(/^[0-9a-f]{64}$/),
  index: z.number().int().min(0).max(65535),
  source: z.enum(['linked', 'pinned', 'platform']),
});
const review = z.object({
  survey: survey.nullable(),
  sponsorship: z.object({
    available: z.boolean(),
    used: z.number().int().nonnegative(),
    limit: z.number().int().positive(),
  }),
});
export type VoteSurvey = z.infer<typeof survey>;
const path = (action: string) =>
  `/voting-center/actions/${encodeURIComponent(action)}/vote`;

export async function getVoteReview(action: string) {
  const { data } = await axiosInstance.get(path(action));
  return review.parse(data);
}

export async function buildDrepVote(
  action: string,
  input: {
    credential: string;
    choice: Choice;
    rationale: RationaleDraft['publication'];
    survey: VoteSurvey | null;
    fee: FeeChoice;
  },
) {
  const { data } = await axiosInstance.post<FeeDraft>(path(action), input);
  return data;
}
