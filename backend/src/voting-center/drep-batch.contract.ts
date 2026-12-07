import { z } from 'zod';
import { actionRef } from '../action-surveys/action-surveys.contract';
import { voteDraftRequest, voteSurvey } from './drep-vote.contract';

const batchFields = voteDraftRequest.pick({ credential: true, fee: true });
const vote = voteDraftRequest.pick({ choice: true, rationale: true }).extend({
  action: actionRef,
});
const uniqueActions = (votes: { action: string }[]) =>
  new Set(votes.map(({ action }) => action)).size === votes.length;
const planVote = vote.extend({ includeSurvey: z.boolean() });

export const batchPlanRequest = batchFields.extend({
  votes: z
    .array(planVote)
    .min(1)
    .max(120)
    .refine(uniqueActions, 'Duplicate actions'),
});
export const batchBuildRequest = batchFields.extend({
  votes: z
    .array(planVote.extend({ survey: voteSurvey.nullable() }))
    .min(1)
    .max(120)
    .refine(uniqueActions, 'Duplicate actions'),
});
export type BatchPlanRequest = z.infer<typeof batchPlanRequest>;
export type BatchBuildRequest = z.infer<typeof batchBuildRequest>;
