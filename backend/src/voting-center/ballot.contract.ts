import { z } from 'zod';
import { voteDraftRequest } from './drep-vote.contract';
import { actionRef } from '../action-surveys/action-surveys.contract';

export const ballotChoice = voteDraftRequest
  .pick({ choice: true, rationale: true })
  .extend({ includeSurvey: z.boolean(), inBallot: z.boolean() });
export const ballotAction = actionRef;
export type BallotChoice = z.infer<typeof ballotChoice>;
export type BallotIdentity = { credential: string; role: string };
export type BallotEntry = BallotChoice & {
  action: string;
  removedReason: 'closed' | 'enacted' | 'dropped' | 'draft_deleted' | null;
};
