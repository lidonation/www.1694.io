import { z } from 'zod';

const count = z.number().int().nonnegative();
/** One row of `GET /surveys`, as the read API classifies it (#663, #670). */
export const surveyListRow = z.object({
  tx_hash: z.string().regex(/^[0-9a-f]{64}$/),
  survey_index: count,
  spec_version: z.number().int().nullable(),
  title: z.string().nullable().optional(),
  // A source or status this build does not know degrades one row, never the list.
  source: z.enum(['cip179', 'voting-center', 'govtool']).catch('cip179'),
  status: z
    .enum(['open', 'closed', 'cancelled', 'sealed', 'invalid', 'unsupported'])
    .optional()
    .catch(undefined),
  valid: z.boolean(),
  invalid_reason: z.string().nullable().optional(),
  final: z.boolean().optional(),
  eligible_roles: z.array(z.number().int()).nullable(),
  end_epoch: count.nullable(),
  closes_at: count.nullable().optional(),
  question_count: count.optional(),
  question_types: z.array(count).optional(),
  answers_received: count.optional(),
  answers_counted: count.optional(),
  submission_mode: z.number().int().nullable(),
  drand_chain_hash: z.string().nullable().optional(),
  drand_round: count.nullable().optional(),
  reveal_status: z.string().nullable().optional(),
  action_ref: z.string().nullish(),
  linked_actions: z
    .array(
      z.object({
        tx_hash: z.string(),
        index: count,
        valid: z.boolean(),
        invalid_reason: z.string().nullish(),
      }),
    )
    .default([]),
});
export const surveyListPage = z.object({
  data: z.array(surveyListRow),
  next_cursor: z.string().nullable(),
});
export type SurveyListRow = z.infer<typeof surveyListRow>;
export type SurveyListPage = z.infer<typeof surveyListPage>;
export type SurveyListRead =
  { kind: 'ok'; data: SurveyListPage } | { kind: 'unavailable' };

export const govtoolSurveyPage = z.object({
  data: z.array(
    z.object({
      source: z.literal('govtool'),
      routeId: z.string().min(1).optional(),
      proposalId: z.string().regex(/^[1-9][0-9]{0,14}$/),
      pollId: z.string().regex(/^[1-9][0-9]{0,14}$/),
      title: z.string().nullable(),
      status: z.enum(['open', 'closed']),
      responses: count,
    }),
  ),
  next_cursor: z.string().nullable(),
});
export type GovtoolSurveyRow = z.infer<
  typeof govtoolSurveyPage
>['data'][number];
