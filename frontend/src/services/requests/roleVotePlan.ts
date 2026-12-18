import { z } from 'zod';
import axios from '@/services/axiosInstance';
import { choice, surveyRef } from './votingCenter';
import type { FeeChoice } from '@/lib/cardano/votingCenterFees';
import type { BallotEntry } from './votingCenterBallot';

const vote = z
  .object({
    action: z.string(),
    choice,
    rationale: z.object({ url: z.string(), hash: z.string() }).nullable(),
    includeSurvey: z.boolean(),
    survey: surveyRef.nullable(),
    surveyStatus: z.enum(['included', 'opted_out', 'unavailable']),
  })
  .refine(
    (value) => (value.surveyStatus === 'included') === (value.survey !== null),
  );
const plan = z.object({
  payerAddress: z.string().optional(),
  groups: z
    .array(
      z
        .object({
          votes: z.array(vote).min(1),
          feeLovelace: z.string().regex(/^\d+$/),
          size: z.number().int().positive(),
          maxTxSize: z.number().int().positive(),
          overheadBytes: z.number().int().nonnegative(),
          voteBytes: z.array(z.number().int().positive()),
        })
        .refine(
          (group) =>
            group.size <= group.maxTxSize &&
            group.voteBytes.length === group.votes.length,
        ),
    )
    .min(1),
});
export type RoleVoteFee =
  FeeChoice | { mode: 'self-pay'; offlineAddress: string };
export type RoleVotePlan = z.infer<typeof plan>;
export const roleBallotInput = (
  credential: string,
  entries: BallotEntry[],
) => ({
  credential,
  fee: { mode: 'sponsored' as const },
  votes: entries
    .filter((entry) => entry.inBallot)
    .map(({ action, choice, rationale, includeSurvey }) => ({
      action,
      choice,
      rationale,
      includeSurvey,
    })),
});
export async function planRoleBallot(
  input: Omit<ReturnType<typeof roleBallotInput>, 'fee'> & { fee: RoleVoteFee },
  signal?: AbortSignal,
) {
  const { data } = await axios.post('/voting-center/role-votes/plan', input, {
    signal,
  });
  return plan.parse(data);
}
