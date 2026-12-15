import { z } from 'zod';
import axiosInstance from '../axiosInstance';

export type SurveyCount = 'credential' | 'stake' | 'sqrt';
export const tallyCount = z.number().int().nonnegative();
const integer = z.union([
  z.number().int().safe(),
  z.string().regex(/^-?\d{1,40}$/),
]);
export const tallyNumber = z.union([
  z.number().finite(),
  z.string().regex(/^-?\d{1,40}(\.\d)?$/),
]);
export const fraction = z
  .object({
    numerator: z.string().regex(/^-?\d{1,80}$/),
    denominator: z.string().regex(/^[1-9]\d{0,79}$/),
  })
  .nullable();
const weighting = z.object({
  measure: z.enum(['stake', 'sqrt']),
  epoch: tallyCount,
  live: z.boolean(),
  source: z.enum([
    'drep_voting_power',
    'pool_active_stake',
    'stakeholder_stake',
  ]),
  shares: z.array(z.object({ option: tallyCount, share: fraction })).optional(),
  averages: z
    .array(z.object({ option: tallyCount, average: fraction }))
    .optional(),
  mean: fraction.optional(),
  median: integer.nullable().optional(),
});
const questionTally = z.object({
  question_index: tallyCount,
  type_tag: z.number().int().min(0).max(6),
  answered: tallyCount,
  abstain: tallyCount,
  figures: z.record(z.string(), z.unknown()),
  weighting: weighting.optional().catch(undefined),
});
const tally = z.object({
  phase: z.enum(['sealed', 'provisional', 'final']),
  answers_counted: tallyCount,
  answers_received: tallyCount,
  exclusion_counts: z.record(z.string(), tallyCount),
  roles: z.array(
    z.object({
      role: tallyCount,
      answered: tallyCount,
      sealed_answers_received: tallyCount,
      questions: z.array(questionTally),
      weighted: z.boolean().optional(),
    }),
  ),
});
const envelope = z.union([
  z.object({ epoch: tallyCount, data: tally }),
  z.object({
    epoch: tallyCount,
    data: z.null(),
    status: z.literal('unsupported'),
  }),
]);
export type SurveyTally = z.infer<typeof envelope>;
export type TallyQuestion = z.infer<typeof questionTally>;
export type TallyRole = z.infer<typeof tally>['roles'][number];

export async function getSurveyTally(
  tx: string,
  index: number,
  count: SurveyCount,
  signal?: AbortSignal,
): Promise<SurveyTally> {
  const hash = z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .parse(tx);
  const surveyIndex = tallyCount.max(65535).parse(index);
  const response = await axiosInstance.get<unknown>(
    `/surveys/${hash}/${surveyIndex}/tally`,
    {
      params: count === 'credential' ? undefined : { count },
      signal,
    },
  );
  return envelope.parse(response.data);
}
