import { z } from 'zod';

/** CIP-179 allows at most 256 questions and options; the largest value is a 20-digit integer. */
const QUESTION_MAX = 256;
const VALUE_MAX = 32;
export const SURVEY_PROGRESS_RATIONALE_MAX = 5000;
const option = z
  .number()
  .int()
  .min(0)
  .max(QUESTION_MAX - 1);
const questionKey = z.string().regex(/^(?:0|[1-9]\d{0,2})$/);

/** One question's unsubmitted input, the shape the answer form edits. */
export const questionDraft = z.strictObject({
  skipped: z.boolean().optional(),
  choices: z.array(option).max(QUESTION_MAX).optional(),
  number: z.string().max(VALUE_MAX).optional(),
  values: z.record(questionKey, z.string().max(VALUE_MAX)).optional(),
});

export const surveyAnswerProgress = z.strictObject({
  drafts: z
    .record(questionKey, questionDraft)
    .refine((drafts) => Object.keys(drafts).length <= QUESTION_MAX),
  position: z
    .number()
    .int()
    .min(0)
    .max(QUESTION_MAX - 1),
  rationale: z.string().max(SURVEY_PROGRESS_RATIONALE_MAX).nullable(),
});
export type SurveyAnswerProgress = z.infer<typeof surveyAnswerProgress>;
export type SurveyProgressIdentity = { role: string; credential: string };
