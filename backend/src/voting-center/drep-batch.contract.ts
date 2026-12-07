import { z } from 'zod';
import { actionRef } from '../action-surveys/action-surveys.contract';
import { voteDraftRequest, voteSurvey } from './drep-vote.contract';

const batchFields = voteDraftRequest.pick({ credential: true, fee: true });
const vote = voteDraftRequest.pick({ choice: true, rationale: true }).extend({
  action: actionRef,
});
const uniqueVotes = <T extends z.ZodType<{ action: string }>>(item: T) =>
  z
    .array(item)
    .min(1)
    .max(120)
    .refine(
      (votes) =>
        new Set(votes.map(({ action }) => action)).size === votes.length,
      'Duplicate actions',
    );

export const batchPlanRequest = batchFields.extend({
  votes: uniqueVotes(vote.extend({ includeSurvey: z.boolean() })),
});
export const batchBuildRequest = batchFields.extend({
  votes: uniqueVotes(
    vote.extend({ survey: voteSurvey.nullable(), includeSurvey: z.boolean() }),
  ),
});
export type BatchPlanRequest = z.infer<typeof batchPlanRequest>;
export type BatchBuildRequest = z.infer<typeof batchBuildRequest>;
