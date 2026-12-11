import { z } from 'zod';
import type { FeeChoice, FeeDraft } from '@/lib/cardano/votingCenterFees';
import axiosInstance from '@/services/axiosInstance';
import { choice, surveyRef } from './votingCenter';

const hash = z.string().regex(/^[0-9a-f]{64}$/);
const vote = z.object({
  action: z.string().regex(/^[0-9a-f]{64}#\d{1,5}$/),
  choice,
  rationale: z.object({ url: z.string(), hash }).nullable(),
  includeSurvey: z.boolean(),
  survey: surveyRef.nullable(),
});
const plan = z.object({
  groups: z
    .array(
      z.object({
        overheadBytes: z.number().int().nonnegative(),
        voteBytes: z.array(z.number().int().positive()),
        size: z.number().int().positive(),
        maxTxSize: z.number().int().positive(),
        feeLovelace: z.string().regex(/^\d+$/),
        votes: z.array(vote).min(1),
      }),
    )
    .min(1),
});

export type BatchVote = z.infer<typeof vote>;
export type BatchGroup = z.infer<typeof plan>['groups'][number];
const path = '/voting-center/drep-batch';

export async function planDrepBatch(
  credential: string,
  votes: Omit<BatchVote, 'survey'>[],
  fee: FeeChoice,
) {
  const { data } = await axiosInstance.post(`${path}/plan`, {
    credential,
    votes,
    fee,
  });
  return plan.parse(data).groups;
}

export async function buildDrepBatch(
  credential: string,
  votes: BatchVote[],
  fee: FeeChoice,
) {
  const { data } = await axiosInstance.post<FeeDraft>(`${path}/build`, {
    credential,
    votes,
    fee,
  });
  return data;
}
